// End to end: the WhatsApp, delivery note and margin story in a real browser, from "Reset this story", twice.
// Uses the Chrome already on this Mac through the DevTools protocol (Playwright is not installed: installing it means a
// download the owner has not approved). Run against a production build:
//   node scripts/e2e-hero.mjs [--base http://localhost:3220] [--runs 2]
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

async function play(n) {
  const steps = [];
  const step = async (name, fn) => { const t = Date.now(); try { const detail = await fn(); steps.push({ name, ok: true, ms: Date.now() - t, ...(detail ? { detail } : {}) }); } catch (e) { steps.push({ name, ok: false, error: String(e.message ?? e) }); throw e; } };
  errors = [];
  try {
    await step("Reset this story (Purchasing)", async () => {
      await go("/stock"); if ((await as("u-buy")) !== 200) throw new Error("role switch failed");
      await go("/settings");
      await waitFor("[...document.querySelectorAll('button')].some((b) => b.innerText.includes('Reset this story'))");
      await click("Reset this story");
      await waitFor("document.body.innerText.includes('Story reset')", 15000);
    });
    await step("WhatsApp reply: apply both proposed changes", async () => {
      await go("/forecast?tab=approvals&request=PR-LIS-0902");
      await waitFor("document.getElementById('order-thread')?.innerText.includes('Proposed change')", 15000);
      const before = await text("#order-thread");
      if (!before.includes("12 kg") || !before.includes("€38.50")) throw new Error("proposals not as planted");
      await click("Apply change", "#order-thread"); await waitFor("document.querySelectorAll('#order-thread button').length && [...document.querySelectorAll('#order-thread button')].filter(b=>b.innerText.includes('Apply change')).length === 1", 10000);
      await click("Apply change", "#order-thread"); await waitFor("document.getElementById('order-thread').innerText.includes('both applied')", 10000);
      const r = await api("/api/purchasing/PR-LIS-0902");
      const salmon = r.request.lines.find((l) => l.ingredientId === "salmon");
      if (salmon.qty !== 8 || salmon.unitPrice !== 38.5) throw new Error(`order not updated: ${salmon.qty} at ${salmon.unitPrice}`);
      return "Salmon 12 kg at €35.00 became 8 kg at €38.50, applied by Nadia Rahman";
    });
    let foundBefore;
    await step("Delivery note: read the sample note for PO-LIS-0903", async () => {
      await go("/deliveries");
      await waitFor("document.getElementById('credits')?.innerText.includes('being chased')", 15000);
      foundBefore = await text("#credits");
      await click("Check delivery note", "#notes");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('The note for PO-LIS-0903')");
      await click("The note for PO-LIS-0903", "[role=dialog]");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('2 differences')", 10000);
      const d = await text("[role=dialog]");
      for (const must of ["Matched", "Low confidence", "Short delivery", "€35.00", "Price above agreed", "€52.00"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      return "Matched to PO-LIS-0903: short delivery €35.00, price above agreed €52.00, one low confidence line";
    });
    await step("Confirm delivery: credit requests sent and chased", async () => {
      await click("Confirm delivery", "[role=dialog]");
      await waitFor("!document.querySelector('[role=dialog]')", 10000);
      await waitFor("document.getElementById('credits')?.innerText.includes('€185 being chased')", 10000);
      const after = await text("#credits");
      const num = (s, word) => Number((s.match(new RegExp(`€([\\d,]+) ${word}`)) ?? [])[1]?.replace(/,/g, ""));
      const f0 = num(foundBefore, "found"), f1 = num(after, "found");
      if (f1 - f0 !== 87) throw new Error(`found moved by ${f1 - f0}, expected 87`);
      // The line adds up: found = recovered + being chased + not asked for.
      if (num(after, "found") !== num(after, "recovered") + num(after, "being chased") + num(after, "not asked for yet")) throw new Error("the found line does not add up");
      const order = await api("/api/purchasing/PR-LIS-0903");
      if (order.request.status !== "received") throw new Error(`order is ${order.request.status}`);
      return `found €${f0} to €${f1}; €185 being chased; order received`;
    });
    await step("Margin alert: the F&B director raises the selling price", async () => {
      if ((await as("u-fnb")) !== 200) throw new Error("role switch failed");
      const menu = await api("/api/menu?v=e2e");
      const a = menu.menu.marginAlerts.find((x) => x.name === "Lobster linguine");
      if (!a || Math.abs(a.drop - 5) > 0.05) throw new Error(`lobster alert ${JSON.stringify(a)}`);
      await go(`/alerts?margin=${encodeURIComponent(a.id)}`);
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('What to do')", 15000);
      const d = await text("[role=dialog]");
      // The margins move a little from day to day (weighted average cost over a moving 90 days): check the day's own figures.
      const pct = (x) => `${(Math.round(x * 1000) / 10).toFixed(1)}%`;
      for (const must of ["€85.00", "€98.00", pct(a.marginBefore), pct(a.marginAfter), `€${Math.round(a.monthlyImpact)} less`, "Raise selling price", "Switch supplier", "Adjust portion", "Accept"]) if (!d.includes(must)) throw new Error(`missing "${must}"`);
      await click("Raise selling price", "[role=dialog]");
      await click("Record decision", "[role=dialog]");
      await waitFor("document.querySelector('[role=dialog]')?.innerText.includes('Decided: Raise selling price')", 10000);
      const done = await text("[role=dialog]");
      if (!done.includes("€44.50 in the till") || !done.includes("Marco Bellini")) throw new Error("decision not recorded as expected");
      return `Lobster linguine down 5.0 points (${pct(a.marginBefore)} to ${pct(a.marginAfter)}); €39.00 to €44.50 recommended for the till, recorded by Marco Bellini`;
    });
  } catch { /* the failing step is recorded */ }
  const consoleErrors = [...errors];
  const ok = steps.every((s) => s.ok) && steps.length === 5 && consoleErrors.length === 0;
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
