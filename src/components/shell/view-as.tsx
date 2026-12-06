"use client";
// Public demo: a page that belongs to another role says so, and opens it as that role in one click, as the role picker
// would. Used where the person showing the demo would otherwise have to know which role to pick (invoices are checked
// by the Financial Controller, not by purchasing). Outside the public demo it shows nothing.
import { useState } from "react";
import { Note, report, textLink } from "@/components/ui";
import { clearDataset } from "@/lib/data/dataset";
import { api, reloadTo, useSession } from "@/lib/api";
import { useDemo } from "@/lib/store";

export function ViewAs({ userId, to, why, label }: { userId: string; to: string; why: string; label: string }) {
  const roles = useSession((s) => s.demoRoles);
  const signOut = useDemo((s) => s.signOut);
  const [busy, setBusy] = useState(false);
  if (!roles?.some((r) => r.userId === userId)) return null;
  const open = async () => {
    setBusy(true);
    try {
      await api("/api/auth/demo", { method: "POST", body: { userId } });
      signOut();
      clearDataset();
      reloadTo(to);
    } catch (e) {
      report({ ok: false, error: e instanceof Error ? e.message : "That role could not open." }, "");
      setBusy(false);
    }
  };
  return (
    <Note>
      {why}{" "}
      <button type="button" onClick={open} disabled={busy} className={textLink}>{label}</button>
    </Note>
  );
}
