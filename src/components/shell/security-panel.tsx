"use client";
// Settings > Security, for admins (settings.audit): two-step sign-in in the group, where the records are kept and how they
// are protected, and the read-only audit log. Only the owner or general manager (security.manage) can require two-step
// sign-in or reset someone's. Everything shown comes from the server, for the person's own hotel group only.
import { useEffect, useState } from "react";
import { Section } from "@/components/disclosure";
import { Badge, Note, Panel, Segmented, Td, Th, cn, rowClass, textLink, type Tone } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/hooks";
import { fmtDate } from "@/lib/util";
import type { AuditKind, SecurityView } from "@/lib/server/security";

const KIND_TONE: Record<AuditKind, Tone> = { "Sign-in": "neutral", Security: "ink", Approval: "accent", Order: "neutral", "Price change": "warn", Change: "neutral" };
type Filter = "all" | "Sign-in" | "Order" | "Approval" | "Price change";
const FILTERS: { value: Filter; label: string }[] = [{ value: "all", label: "All" }, { value: "Sign-in", label: "Sign-ins" }, { value: "Order", label: "Orders" }, { value: "Approval", label: "Approvals" }, { value: "Price change", label: "Price changes" }];

/** Times from the access log carry seconds; dates from older records are days only. */
const when = (at: string) => (at.length <= 10 ? fmtDate(at) : new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }));

export function SecurityPanel() {
  // Read again after each change: the version in the address makes it a new read.
  const [version, setVersion] = useState(0);
  const { data } = useApi<SecurityView>(`/api/security?v=${version}`);
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => {
    const again = () => setVersion((v) => v + 1);
    window.addEventListener("tyll:mfa", again);
    return () => window.removeEventListener("tyll:mfa", again);
  }, []);
  const [error, setError] = useState("");

  const post = async (body: unknown) => {
    setError("");
    try {
      await api("/api/security", { method: "POST", body });
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save.");
    }
  };

  if (data === undefined) return <Panel id="security" title="Security"><Note>Loading.</Note></Panel>;
  if (!data) return <Panel id="security" title="Security"><Note>Security could not be loaded.</Note></Panel>;
  const using = data.people.filter((p) => p.mfa).length;
  // A copy on the presenter's own computer is plain HTTP by nature; only a hosted link without HTTPS is a warning.
  const local = typeof window !== "undefined" && ["localhost", "127.0.0.1"].includes(window.location.hostname);
  const entries = data.entries.filter((e) => filter === "all" || e.kind === filter);

  return (
    <Panel id="security" className="scroll-mt-24" title="Security" description="Sign-in, where your group's records are kept and how they are protected, and who did what. Only your own hotel group's people and records are shown." flush>
      <dl className="grid grid-cols-1 gap-x-8 gap-y-4 px-6 pb-5 text-sm sm:grid-cols-2 xl:grid-cols-4">
        <div>
          <dt className="text-[13px] text-steel">Two-step sign-in</dt>
          <dd className="mt-0.5 text-ink">{`${using} of ${data.people.length} people use it`}</dd>
          <dd className="text-[13px] text-steel">{data.requireMfa ? "Required for everyone" : "Not required in this demo. A group can require it for everyone."}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-steel">Data region</dt>
          <dd className="mt-0.5 text-ink">{data.region ?? "Chosen with each customer"}</dd>
          <dd className="text-[13px] text-steel">{data.region ? "Where the host keeps the records" : "Agreed before go-live. This demo server has none set."}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-steel">Encryption in transit</dt>
          <dd className="mt-0.5"><Badge tone={data.https ? "pos" : local ? "ink" : "warn"}>{data.https ? "On, HTTPS" : local ? "Local copy" : "Off on this link"}</Badge></dd>
          <dd className="mt-1 text-[13px] text-steel">{data.https ? "This page reached the server encrypted" : local ? "This copy runs on your own computer over plain HTTP. A hosted install runs behind HTTPS only." : "This link uses plain HTTP. A hosted install runs behind HTTPS only."}</dd>
        </div>
        <div>
          <dt className="text-[13px] text-steel">Encryption at rest</dt>
          {data.atRest ? (
            <>
              <dd className="mt-0.5"><Badge tone="pos">On</Badge></dd>
              <dd className="mt-1 text-[13px] text-steel">{`${data.atRest}. As stated by the host.`}</dd>
            </>
          ) : (
            <>
              <dd className="mt-0.5"><Badge tone="ink">Set by the host</Badge></dd>
              <dd className="mt-1 text-[13px] text-steel">Agreed with each customer: Tyll&rsquo;s files are encrypted at rest when the host encrypts its disk. Not confirmed for this demo server.</dd>
            </>
          )}
        </div>
      </dl>
      <div className="border-t border-hair px-6 py-4 text-sm text-graphite">
        <p>{`The records of ${data.group} are kept in their own files, apart from every other hotel group, and each file is checked on every read. Passwords, PINs and session keys are stored only as salted hashes.`}</p>
      </div>

      <div className="border-t border-hair px-6 py-4">
        {data.publicDemo ? (
          <Note>{"After the password, each person enters a code from an authenticator app. Each manager can turn it on in Settings, and the owner or general manager can require it for everyone. The demo opens without sign-in, so here it is shown, never asked for."}</Note>
        ) : data.canManage ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <span className="text-sm text-ink">{`Require two-step sign-in for everyone in ${data.group}`}</span>
            <Segmented size="sm" label="Require two-step sign-in" value={data.requireMfa ? "on" : "off"} onChange={(v) => void post({ action: "require", on: v === "on" })} options={[{ value: "off", label: "Off" }, { value: "on", label: "On" }]} />
            <span className="text-[13px] text-steel">{data.requireMfa ? "Each person sets it up at their next sign-in." : "Each person can turn it on in Settings."}</span>
          </div>
        ) : (
          <p className="text-sm text-graphite">{data.requireMfa ? "Two-step sign-in is required for everyone. The owner or general manager can change this." : "Two-step sign-in is up to each person. The owner or general manager can require it."}</p>
        )}
        {error && <p className="mt-2 text-[13px] text-neg" role="alert">{error}</p>}
      </div>

      <Section id="settings.security.people" className="border-t border-hair" title="People and two-step sign-in" summary={`${using} of ${data.people.length} people use it.`} flush>
        <table className="w-full text-sm">
          <thead><tr><Th>Person</Th><Th>Role</Th><Th>Two-step sign-in</Th>{data.canManage && !data.publicDemo && <Th> </Th>}</tr></thead>
          <tbody>
            {data.people.map((p) => (
              <tr key={p.id} className={rowClass}>
                <Td><span className="text-ink">{p.name}</span><span className="block text-xs text-steel">{p.title}</span></Td>
                <Td className="text-graphite">{p.role}</Td>
                <Td><Badge tone={p.mfa ? "pos" : "neutral"}>{p.mfa ? "On" : "Off"}</Badge></Td>
                {data.canManage && !data.publicDemo && <Td>{p.mfa && <button type="button" className={textLink} onClick={() => void post({ action: "reset", userId: p.id })}>Reset after a lost phone</button>}</Td>}
              </tr>
            ))}
          </tbody>
        </table>
      </Section>

      <div className="border-t border-hair">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 pb-3 pt-4">
          <h3 className="text-sm font-medium text-ink">Audit log</h3>
          <Segmented size="sm" label="Show" value={filter} onChange={setFilter} options={FILTERS} />
        </div>
        <div className="scroll-thin max-h-[420px] overflow-y-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-paper"><tr><Th>Time</Th><Th>Person</Th><Th>Kind</Th><Th>What happened</Th><Th>Detail</Th></tr></thead>
            <tbody>
              {entries.slice(0, 200).map((a, i) => (
                <tr key={i} className={rowClass}>
                  <Td className="num whitespace-nowrap text-graphite">{when(a.at)}</Td>
                  <Td className="whitespace-nowrap">{a.who}</Td>
                  <Td><Badge tone={KIND_TONE[a.kind]}>{a.kind}</Badge></Td>
                  <Td className={cn("whitespace-nowrap", /failed|locked|blocked|wrong/i.test(a.action) ? "text-warn" : "text-ink")}>{a.action}</Td>
                  <Td className="text-graphite">{a.detail}</Td>
                </tr>
              ))}
            </tbody>
          </table>
          {!entries.length && <p className="px-6 pb-5 text-sm text-steel">Nothing recorded yet.</p>}
        </div>
        <Note className="px-6 py-4">Read only. Roles are fixed in this demo, so there are no role changes to record.</Note>
      </div>
    </Panel>
  );
}
