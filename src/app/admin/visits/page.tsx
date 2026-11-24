"use client";
// For the Tyll team: who is on the demo now, what visitors look at and for how long, and what was sent to the team.
// Only visitors who agreed are recorded. Open on the computer running Tyll, or with the admin key.
import { useCallback, useEffect, useState } from "react";
import { Badge, Button, EmptyState, Field, Note, PageHeader, Panel, Segmented, Skeleton, SummaryBar, TableWrap, Td, Th, WidgetError, rowClass } from "@/components/ui";
import { TyllLogo } from "@/components/brand";
import { ALL_ITEMS } from "@/lib/nav";
import type { AdminWho } from "@/lib/server/admin";
import type { VisitReport as Base } from "@/lib/server/visits";

type VisitReport = Base & { who: AdminWho };

type Days = "1" | "7" | "30" | "90";
type State = { kind: "loading" } | { kind: "ready"; r: VisitReport } | { kind: "locked"; needsKey: boolean; github: boolean; error: string } | { kind: "error" };

const dur = (s: number | null | undefined) => (s === null || s === undefined ? "" : s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s` : `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`);
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const STATUS: Record<string, { label: string; tone: "pos" | "neg" | "neutral" | "warn" }> = { sent: { label: "Sent", tone: "pos" }, failed: { label: "Failed", tone: "neg" }, queued: { label: "Sending", tone: "warn" }, logged: { label: "Logged, not sent", tone: "neutral" } };

export default function VisitsPage() {
  const [days, setDays] = useState<Days>("7");
  // Outside visitors by default: the team, tests on the computer running Tyll and AI browsers are left out.
  const [everyone, setEveryone] = useState(false);
  const [state, setState] = useState<State>({ kind: "loading" });
  const [marked, setMarked] = useState(false);
  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/visits?days=${days}${everyone ? "&everyone=1" : ""}`, { cache: "no-store" }).catch(() => null);
    if (!res) return setState({ kind: "error" });
    if (res.status === 401) { const j = await res.json(); return setState({ kind: "locked", needsKey: !!j.needsKey, github: !!j.github, error: j.error }); }
    if (!res.ok) return setState({ kind: "error" });
    setState({ kind: "ready", r: await res.json() });
  }, [days, everyone]);
  // Whoever opens this page is the team: this browser's own visits stop counting as a prospect's.
  useEffect(() => {
    if (state.kind !== "ready" || marked) return;
    setMarked(true); // eslint-disable-line react-hooks/set-state-in-effect
    let me: string | null = null;
    try { const c = JSON.parse(localStorage.getItem("tyll-visit-consent-v1") ?? "null"); me = c?.choice === "yes" ? c.visitorId : null; } catch { /* private window */ }
    if (me) void fetch("/api/admin/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ me }) }).then(() => load());
  }, [state.kind, marked, load]);
  useEffect(() => {
    // Loads at once, then again every 30 seconds: who is on the demo now changes by the minute.
    const first = setTimeout(() => void load(), 0);
    const t = setInterval(() => void load(), 30000);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [load]);

  return (
    <main className="mx-auto w-full max-w-[1200px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <TyllLogo height={22} />
      <PageHeader title="Demo visits" lead="Who is on the demo, which pages they open and for how long. Only visitors who agreed in the banner are recorded; no names, emails or IP addresses.">
        {state.kind === "ready" && (
          <span className="flex flex-wrap items-center gap-2">
            <Segmented label="Who" value={everyone ? "all" : "outside"} onChange={(v) => setEveryone(v === "all")} options={[{ value: "outside", label: "Outside visitors" }, { value: "all", label: "Everyone" }]} />
            <Segmented label="Period" value={days} onChange={setDays} options={[{ value: "1", label: "24 hours" }, { value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} />
            <a href={`/api/admin/visits?days=${days}&format=csv${everyone ? "&everyone=1" : ""}`} className="inline-flex h-10 items-center rounded-full border border-line px-4 text-sm text-ink hover:bg-cloud">Download CSV</a>
            {state.r.who.via !== "local" && <SignedIn who={state.r.who} onOut={() => void load()} />}
          </span>
        )}
      </PageHeader>
      {state.kind === "loading" && <Skeleton className="h-64 w-full" />}
      {state.kind === "error" && <WidgetError onRetry={() => void load()}>Visits could not load.</WidgetError>}
      {state.kind === "locked" && <SignIn needsKey={state.needsKey} github={state.github} error={state.error} onDone={() => void load()} />}
      {state.kind === "ready" && <Report r={state.r} onChange={() => void load()} onEveryone={() => setEveryone(true)} />}
    </main>
  );
}

function SignIn({ needsKey, github, error, onDone }: { needsKey: boolean; github: boolean; error: string; onDone: () => void }) {
  const [key, setKey] = useState("");
  const [msg, setMsg] = useState("");
  // GitHub sends people back here with ?error= when the sign-in did not work.
  const [returned] = useState(() => (typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("error")));
  if (!needsKey && !github) return <Panel><EmptyState title="This page is not available here">{error}</EmptyState></Panel>;
  return (
    <Panel title="Sign in to see demo visits" description="For the Tyll team only.">
      {returned && <p role="alert" className="mb-4 rounded-xl border border-neg/25 bg-neg-soft px-4 py-3 text-sm text-ink">{returned === "github" ? "GitHub sign-in is not set up on this server." : returned}</p>}
      <div className="flex max-w-md flex-col gap-5">
        {github && <a href="/api/admin/github/start" className="inline-flex h-11 items-center justify-center rounded-full bg-accent px-5 text-sm font-medium text-on-accent hover:bg-accent-hover">Sign in with GitHub</a>}
        {needsKey && (
          <form className="flex flex-col gap-3" onSubmit={async (e) => {
            e.preventDefault();
            const r = await fetch("/api/admin/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
            if (r.ok) onDone(); else setMsg((await r.json()).error ?? "That key is not right.");
          }}>
            {github && <p className="text-[13px] text-steel">Or use the admin key.</p>}
            <Field label="Admin key" type="password" autoComplete="current-password" value={key} onChange={(e) => setKey(e.target.value)} error={msg || undefined} />
            <Button type="submit" variant={github ? "secondary" : "primary"} disabled={!key}>Open visits</Button>
          </form>
        )}
      </div>
    </Panel>
  );
}

function SignedIn({ who, onOut }: { who: AdminWho; onOut: () => void }) {
  return (
    <span className="flex items-center gap-2 text-[13px] text-graphite">
      {who.via === "github" ? <>Signed in as <span className="font-medium text-ink">@{who.login}</span></> : "Signed in with the admin key"}
      <Button size="sm" variant="ghost" onClick={async () => { await fetch("/api/admin/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }); window.history.replaceState(null, "", "/admin/visits"); onOut(); }}>Sign out</Button>
    </span>
  );
}

function Report({ r, onChange, onEveryone }: { r: VisitReport; onChange: () => void; onEveryone: () => void }) {
  const mark = async (n: number | null, internal: boolean) => {
    if (n === null) return;
    await fetch("/api/admin/visits", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ n, internal }) });
    onChange();
  };
  const t = r.totals;
  const seen = new Set(r.pages.map((p) => p.page));
  const unopened = ALL_ITEMS.filter((i) => !seen.has(i.label)).map((i) => i.label);
  return (
    <>
      <SummaryBar items={[
        { label: "On the demo now", value: t.onNow, tone: t.onNow ? "pos" : undefined, compare: { text: "Active in the last 5 minutes", good: null } },
        { label: "Visitors today", value: t.visitorsToday, compare: { text: `${t.viewsToday} page ${t.viewsToday === 1 ? "view" : "views"} today`, good: null } },
        { label: `Visitors, ${r.days === 1 ? "24 hours" : `${r.days} days`}`, value: t.visitors, compare: { text: `${t.visits} ${t.visits === 1 ? "visit" : "visits"}, ${t.views} page views`, good: null } },
        { label: "Average visit", value: dur(t.avgVisitSeconds) || "0s", compare: { text: "Time with the page in view", good: null } },
      ]} />
      {!r.everyone && (
        <p className="text-[13px] text-graphite">
          Outside visitors only. Left out: AI assistants and automated browsers (never recorded){t.hidden ? <>, and {t.hidden} {t.hidden === 1 ? "visitor" : "visitors"} from your team or this computer. <button type="button" className="text-accent-ink underline underline-offset-4" onClick={onEveryone}>Show everyone</button></> : ", your team and this computer."}
        </p>
      )}

      <Panel title="Visits" description="Newest first. Each visit lists the pages in the order they were opened, with the time spent on each." flush>
        {r.visits.length === 0 ? <div className="p-6"><EmptyState title={r.everyone || !t.hidden ? "No visits recorded yet" : "No outside visitors in this period"}>Visits appear here once someone opens the demo and agrees to be recorded.</EmptyState></div> : (
          <ul className="divide-y divide-line">
            {r.visits.map((v) => (
              <li key={v.id} className="px-5 py-4 sm:px-6">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                  <span className="font-semibold text-ink">{v.visitor}</span>
                  {v.live && <Badge tone="pos">On the demo now</Badge>}
                  {v.internal && <Badge tone="neutral">{v.internal === "local" ? "This computer" : "Your team"}</Badge>}
                  <span className="text-graphite">{v.returning ? "Returning" : "First visit"}, on a {v.device}</span>
                  <span className="text-steel">{when(v.start)}, {dur(v.seconds) || "under a second"}, {v.path.length} {v.path.length === 1 ? "page" : "pages"}</span>
                  <Button size="sm" variant="ghost" className="ms-auto" onClick={() => void mark(v.n, !v.internal)}>{v.internal ? "Count as outside visitor" : "Hide: our team or a test"}</Button>
                </p>
                <ol className="mt-2 flex flex-wrap gap-1.5 text-[13px]" aria-label={`Pages opened by ${v.visitor}`}>
                  {v.path.map((p, i) => (
                    <li key={i} className="rounded-full border border-line bg-cloud px-2.5 py-0.5 text-ink">
                      {p.page}{p.seconds !== null && <span className="text-steel">, {dur(p.seconds)}</span>}{p.role && <span className="text-steel">, as {p.role}</span>}
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        )}
      </Panel>

      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <Panel title="Pages" description="Most viewed first. Average time counts only time with the page in view." flush>
          {r.pages.length === 0 ? <div className="p-6"><EmptyState title="No pages viewed in this period" /></div> : (
            <TableWrap>
              <table className="w-full text-table">
                <thead><tr><Th>Page</Th><Th align="right">Views</Th><Th align="right">Visitors</Th><Th align="right">Average time</Th></tr></thead>
                <tbody>
                  {r.pages.map((p) => (
                    <tr key={p.page} className={rowClass}><Td className="text-ink">{p.page}</Td><Td align="right" className="num">{p.views}</Td><Td align="right" className="num">{p.visitors}</Td><Td align="right" className="num">{dur(p.avgSeconds) || "n/a"}</Td></tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          )}
          {unopened.length > 0 && <p className="px-6 py-4 text-[13px] text-graphite"><span className="font-medium text-ink">Not opened in this period: </span>{unopened.join(", ")}.</p>}
        </Panel>
        <div className="space-y-5">
          <Panel title="Roles used">
            {r.roles.length === 0 ? <p className="text-sm text-graphite">None yet.</p> : (
              <ul className="space-y-1.5 text-sm">{r.roles.map((x) => <li key={x.role} className="flex justify-between gap-3"><span className="text-ink">{x.role}</span><span className="num text-graphite">{x.views} views</span></li>)}</ul>
            )}
          </Panel>
          <Panel title="Messages to the team" description={r.delivery === "Not configured" ? "Not connected: messages are logged here and not sent." : `Sent by ${r.delivery}.`}>
            {r.alerts.length === 0 ? <p className="text-sm text-graphite">None yet. A message is made when a visit starts, and a summary of the day before on the first visit of each day.</p> : (
              <ul className="space-y-3">
                {r.alerts.map((a) => (
                  <li key={a.id} className="text-sm">
                    <p className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs text-steel">{when(a.at)}, {a.kind === "daily" ? "daily summary" : "visit started"}</span><Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge></p>
                    <p className="mt-0.5 text-ink">{a.text}</p>
                    {a.status === "failed" && a.detail && <p className="text-xs text-neg">{a.detail}</p>}
                  </li>
                ))}
              </ul>
            )}
            {r.delivery === "Not configured" && <Note className="mt-4">To receive them, set TYLL_SLACK_WEBHOOK_URL for Slack, or TYLL_EMAIL_PROVIDER=resend with RESEND_API_KEY, TYLL_EMAIL_FROM and TYLL_VISIT_ALERT_EMAIL for email, on the server.</Note>}
          </Panel>
        </div>
      </div>
      <Note>Records older than {r.retentionDays} days are deleted. A visitor who turns recording off in Settings has their visits erased.</Note>
    </>
  );
}
