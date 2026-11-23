// End to end: the photo capture stories in a real browser, each from "Reset this story", the whole set twice.
// Uses the Chrome already on this Mac through the DevTools protocol (Playwright is not installed: installing it means a
// download the owner has not approved). Run against a production build:
//   node scripts/e2e-photo.mjs [--base http://localhost:3220] [--runs 2]
// Prints one JSON line per run and exits 1 if any step fails or the browser logs an error.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const base = arg("base", "http://localhost:3220");
const runs = Number(arg("runs", "2"));
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const port = 9700 + Math.floor(Math.random() * 200);
const profile = fs.mkdtempSync(path.join(os.tmpdir(), "tyll-e2e-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${profile}`, "--no-first-run", "--window-size=1440,1000", "about:blank"], { stdio: "ignore" });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map();
let errors = [];
const send = (method, params = {}) => new Promise((r) => { const n = ++id; pending.set(n, r); ws.send(JSON.stringify({ id: n, method, params })); });
const ev = async (expression) => {
  const r = await send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
  if (r.result?.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description ?? r.result.exceptionDetails.text);
  return r.result?.result?.value;
};
const go = async (p) => { await send("Page.navigate", { url: base + p }); await sleep(600); await waitFor("document.readyState === 'complete'", 15000); };
async function waitFor(expr, ms = 10000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await ev(`(() => { try { return !!(${expr}); } catch { return false; } })()`)) return true; await sleep(200); }
  throw new Error(`Timed out waiting for: ${expr}`);
}
const text = (sel = "body") => ev(`document.querySelector(${JSON.stringify(sel)})?.innerText ?? ""`);
// Clicks the first visible button whose text contains `label`, inside `within` if given.
async function click(label, within = "body") {
  const ok = await ev(`(() => { const root = document.querySelector(${JSON.stringify(within)}); if (!root) return false;
    const b = [...root.querySelectorAll('button,a')].find((e) => e.offsetParent !== null && !e.disabled && e.innerText.includes(${JSON.stringify(label)}));
    if (!b) return false; b.scrollIntoView({ block: 'center' }); b.click(); return true; })()`);
  if (!ok) throw new Error(`No button "${label}" in ${within}`);
  await sleep(300);
}
const as = (userId) => ev(`fetch('/api/auth/demo',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:'${userId}'})}).then(r=>r.status)`);
const api = (p) => ev(`fetch(${JSON.stringify(p)}).then(r=>r.json())`);

// Ticks every "Looks right" in the open drawer, as a person checking the highlighted fields.
const checkAll = () => ev(`(async () => { for (const l of [...document.querySelectorAll('[role=dialog] label')].filter((x) => x.innerText.trim() === 'Looks right')) { const i = l.querySelector('input'); if (!i.checked) i.click(); await new Promise((r) => setTimeout(r, 120)); } return true; })()`);
const reset = (story) => ev(`fetch('/api/demo/story',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({story:'${story}'})}).then(r=>r.status)`);
const pick = async (title) => { await waitFor(`[...document.querySelectorAll('[role=dialog] button')].some((b) => b.innerText.includes(${JSON.stringify(title)}))`, 15000); await click(title, "[role=dialog]"); };

async function play(n) {
  const steps = [];
  const step = async (name, fn) => { const t = Date.now(); try { const detail = await fn(); steps.push({ name, ok: true, ms: Date.now() - t, ...(detail ? { detail } : {}) }); } catch (e) { steps.push({ name, ok: false, error: String(e.message ?? e) }); throw e; } };
  errors = [];
  try {
    await step("Requisition slip: Purchasing photographs Bar Azulejo's slip and issues it", async () => {
      await go("/stock"); if ((await as("u-buy")) !== 200) throw new Error("role switch failed");
      if ((await reset("requisition")) !== 200) throw new Error("reset failed");
      await go("/stock?tab=requisitions");
      await waitFor("[...document.querySelectorAll('button')].some((b) => b.innerText.includes('Scan a requisition slip'))", 15000);
      const before = await api("/api/requisitions");
      if (before.stock.tonic !== 18) throw new Error(`main store tonic ${before.stock.tonic}`);
      await click("Scan a requisition slip");
      await pick("Bar Azulejo, notepad slip");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('What Tyll read')", 15000);
      const d = await text("[role=dialog]");
      for (const must of ["Main store has 18 units: 6 short", "1 kg of lemons is about 8 lemons", "1 bottle of house gin is 70 cl", "Check highlighted fields (1 left)"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await checkAll();
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Moves 24 lemons, 18 tonic and 1.4 L house gin from Main store to Bar Azulejo')", 5000);
      await click("Confirm", "[role=dialog]");
      await waitFor("document.body.innerText.includes('6 tonic still to come')", 15000);
      const after = await api("/api/requisitions");
      const r = after.requisitions.find((x) => x.slip?.sampleId === "slip-azulejo-note");
      if (!r || r.status !== "partly_issued") throw new Error(`requisition ${r?.status}`);
      if (after.stock.tonic !== 0) throw new Error(`tonic left ${after.stock.tonic}`);
      if (Math.round((before.stock.lemon - after.stock.lemon) * 1000) / 1000 !== 24) throw new Error("lemons did not move by 24");
      if (r.value !== 82.3) throw new Error(`value ${r.value}`);
      return `${r.id} partly issued, €${r.value} charged to Bar Azulejo, main store tonic 18 to 0`;
    });
    await step("Requisition slip: the bar confirms what arrived and sees what is still to come", async () => {
      if ((await as("u-lby")) !== 200) throw new Error("role switch failed");
      await go("/stock?tab=requisitions");
      await waitFor("[...document.querySelectorAll('button')].some((b) => b.innerText.includes('Confirm received'))", 15000);
      await click("Confirm received");
      await waitFor("document.body.innerText.includes('Received. Recorded')", 10000);
      const list = await api("/api/requisitions");
      const r = list.requisitions.find((x) => x.slip?.sampleId === "slip-azulejo-note");
      if (r.status !== "received" || r.stillToCome[0]?.qty !== 6) throw new Error(`status ${r.status}, still to come ${JSON.stringify(r.stillToCome)}`);
      const page = await text("main");
      if (!page.includes("6 tonic still to come")) throw new Error("the bar does not see what is still to come");
      return "received by Karim Nassar; 6 tonic still to come";
    });
    await step("Menu photo: the F&B director applies the new winter menu", async () => {
      if ((await as("u-fnb")) !== 200) throw new Error("role switch failed");
      if ((await reset("menu")) !== 200) throw new Error("reset failed");
      await go("/stock?tab=recipes&scan=menu");
      await pick("Mercado, new winter menu");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('What Tyll read')", 15000);
      const d = await text("[role=dialog]");
      for (const must of ["4 price changes", "3 new dishes", "Renamed?", "Not on the new menu", "Fish and chips", "The till (Simphony) says €18.00", "Check highlighted fields (2 left)"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await checkAll();
      await click("Apply changes", "[role=dialog]");
      await waitFor("document.body.innerText.includes('The chef is asked for 3 recipes')", 15000);
      const m = (await api(`/api/menu?v=e2e${n}`)).menu;
      const want = { soup: 9.5, club: 19, salmon: 29, cheesecake: 10.5 };
      for (const [k, v] of Object.entries(want)) if (m.prices[k] !== v) throw new Error(`${k} at ${m.prices[k]}`);
      if (!m.archived.fishchips) throw new Error("fish and chips not archived");
      if (m.names.caesar !== "Caesar salad, grilled chicken") throw new Error("rename not applied");
      const fresh = m.newDishes.filter((x) => x.source === "photo" && x.status === "needs_recipe").map((x) => x.name);
      if (fresh.length !== 3) throw new Error(`new dishes ${fresh}`);
      await go("/stock?tab=recipes");
      await waitFor("document.querySelector('main')?.innerText.includes('Caesar salad, grilled chicken')", 15000);
      const page = await text("main");
      if (page.includes("Fish and chips")) throw new Error("archived dish still listed");
      return `4 prices, 3 new dishes (${fresh.join(", ")}), fish and chips archived, Caesar salad renamed`;
    });
    await step("Menu photo: the head chef is asked for 3 recipes", async () => {
      if ((await as("u-chef")) !== 200) throw new Error("role switch failed");
      const nots = await api("/api/notifications");
      const list = nots.notifications ?? nots.notices ?? nots;
      if (!JSON.stringify(list).includes("3 new dishes need a recipe")) throw new Error("no notice for the chef");
      return "notice: 3 new dishes need a recipe";
    });
    await step("Recipe photo: the head chef turns the sea bass card into a costed recipe", async () => {
      if ((await as("u-chef")) !== 200) throw new Error("role switch failed");
      if ((await reset("recipe")) !== 200) throw new Error("reset failed");
      await go("/stock?tab=recipes&view=new");
      await waitFor("[...document.querySelectorAll('section')].some((s) => s.innerText.startsWith('Sea bass with lemon butter') && s.innerText.includes('Add recipe from photo'))", 15000);
      await ev(`[...[...document.querySelectorAll('section')].find((s) => s.innerText.startsWith('Sea bass with lemon butter')).querySelectorAll('button')].find((b) => b.innerText.includes('Add recipe from photo')).click()`);
      await pick("Sea bass, handwritten");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Cost per plate')", 15000);
      const d = await text("[role=dialog]");
      for (const must of ["House sub-recipe, linked", "A whole sea bass gives about 45% fillet", "A rule of thumb", "To taste: left out of the cost", "Check highlighted fields (3 left)"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await checkAll();
      await click("Accept recipe", "[role=dialog]");
      await waitFor("document.body.innerText.includes('recipe accepted')", 15000);
      const m = (await api(`/api/menu?v=e2e-r${n}`)).menu;
      const dish = m.newDishes.find((x) => x.name === "Sea bass with lemon butter");
      if (dish.status !== "confirmed" || !dish.confirmed.fromPhoto) throw new Error("recipe not saved from the photo");
      const margin = (dish.price - dish.recipeCost) / dish.price;
      return `Sea bass with lemon butter: €${dish.recipeCost.toFixed(2)} a plate, margin ${(margin * 100).toFixed(1)}% at €${dish.price.toFixed(2)}, the sauce linked`;
    });
    await step("Receiving photos: scale, damaged carton and label on this morning's fish", async () => {
      if ((await as("u-buy")) !== 200) throw new Error("role switch failed");
      if ((await reset("receiving")) !== 200) throw new Error("reset failed");
      await go("/deliveries#notes");
      await waitFor("[...document.querySelectorAll('li')].some((l) => l.innerText.includes('PO-LIS-0903') && l.innerText.includes('Check delivery note'))", 15000);
      await ev(`[...[...document.querySelectorAll('li')].find((l) => l.innerText.includes('PO-LIS-0903') && l.innerText.includes('Check delivery note')).querySelectorAll('button')].find((b) => b.innerText.includes('Check delivery note')).click()`);
      await pick("The note for PO-LIS-0903");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Scale photo')", 15000);
      const inLine = (item, label) => ev(`(() => { const li = [...document.querySelectorAll('[role=dialog] li')].find((l) => l.innerText.startsWith(${JSON.stringify(item)})); const b = [...li.querySelectorAll('button')].find((x) => x.innerText.includes(${JSON.stringify(label)})); b.click(); return true; })()`);
      await inLine("Lobster tail", "Scale photo"); await pick("Scale, lobster tail");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Short weight')", 10000);
      await inLine("Salmon fillet", "Damaged"); await pick("Crushed carton, salmon");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Check highlighted fields (1 left)')", 10000);
      await inLine("Salmon fillet", "Reject");
      await inLine("Salmon fillet", "Label photo"); await pick("Label, salmon fillet");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Expiring soon uses this date')", 10000);
      const d = await text("[role=dialog]");
      for (const must of ["3.80 kg on the scale, 4 kg on the note", "€19.60", "Damaged", "Allergens:", "Fish", "4 differences"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await click("Confirm delivery", "[role=dialog]");
      await waitFor("document.body.innerText.includes('Delivery confirmed')", 15000);
      const order = await api("/api/purchasing/PR-LIS-0903");
      const rc = order.request.receipts.at(-1);
      const lob = rc.lines.find((l) => l.ingredientId === "lobster"), sal = rc.lines.find((l) => l.ingredientId === "salmon");
      if (lob.delivered !== 3.8 || sal.damaged !== 1 || sal.allergens?.[0] !== "Fish" || !sal.expiry) throw new Error(`receipt ${JSON.stringify(rc.lines)}`);
      const withPhoto = order.request.credits.filter((k) => k.evidence).map((k) => k.amount);
      if (withPhoto.join() !== "19.6,35") throw new Error(`credits with a photo ${withPhoto}`);
      const exp = await ev(`fetch('/api/stock/expiry',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({propertyId:'lis',entries:{}})}).then(r=>r.json())`);
      if (!JSON.stringify(exp).includes(sal.batch)) throw new Error("the label's batch is not in Expiring soon");
      return `short weight €19.60 and damaged salmon €35 sent with their photos; salmon use-by ${sal.expiry} from the label in Expiring soon`;
    });
    await step("Empty bottles photo: the bar manager counts Friday's late shift crate", async () => {
      if ((await as("u-lby")) !== 200) throw new Error("role switch failed");
      if ((await reset("empties")) !== 200) throw new Error("reset failed");
      await go("/drinks?open=empties&scan=empties");
      await pick("Bar Azulejo, Friday late shift");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Against the till')", 15000);
      const d = await text("[role=dialog]");
      for (const must of ["House red", "half hidden under a bar towel", "Check highlighted fields (1 left)", "The photo’s count replaces them"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await checkAll();
      await click("Confirm", "[role=dialog]");
      await waitFor("document.body.innerText.includes('Over pouring now works from them')", 15000);
      await go("/drinks?open=empties");
      await waitFor("document.querySelector('main')?.innerText.includes('Based on empty bottles photographed')", 15000);
      const line = await ev(`[...document.querySelectorAll('main li')].find((l) => l.innerText.includes('Based on empty bottles photographed'))?.innerText ?? ""`);
      if (!/late shift, Bar Azulejo/.test(line) || !line.includes("House red")) throw new Error(`marked line: ${line}`);
      return `${line.replace(/\s+/g, " ").slice(0, 120)}`;
    });
  } catch { /* the failing step is recorded */ }
  const consoleErrors = [...errors];
  const ok = steps.every((s) => s.ok) && steps.length === 7 && consoleErrors.length === 0;
  console.log(JSON.stringify({ run: n, ok, steps, consoleErrors }));
  return ok;
}

async function main() {
  let url;
  for (let i = 0; i < 80 && !url; i++) { try { url = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page")?.webSocketDebuggerUrl; } catch { /* starting */ } await sleep(250); }
  if (!url) throw new Error("Chrome did not start");
  ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { pending.get(d.id)(d); pending.delete(d.id); return; }
    if (d.method === "Runtime.exceptionThrown") errors.push(d.params.exceptionDetails?.exception?.description?.slice(0, 200) ?? "exception");
    if (d.method === "Runtime.consoleAPICalled" && d.params.type === "error") errors.push(d.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 200));
    if (d.method === "Network.responseReceived" && d.params.response.status >= 400 && d.params.response.url.startsWith(base)) errors.push(`${d.params.response.status} ${d.params.response.url.replace(base, "")}`);
  };
  await send("Page.enable"); await send("Runtime.enable"); await send("Network.enable");
  let all = true;
  for (let n = 1; n <= runs; n++) all = (await play(n)) && all;
  return all;
}

let ok = false;
try { ok = await main(); } catch (e) { console.error(e); } finally {
  ws?.close(); chrome.kill();
  await new Promise((r) => (chrome.exitCode !== null ? r() : chrome.once("exit", r)));
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* left for the OS */ }
}
process.exit(ok ? 0 : 1);
