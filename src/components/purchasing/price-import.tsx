"use client";
// Import a supplier's price list (Step 4): choose the supplier, pick an Excel or CSV file, check every row, then save.
// The file is read here in the browser and never uploaded; only its rows go to the server, which checks them again.
// Nothing is saved until the buyer presses Save, and a rise above the hotel's threshold opens a price alert.
import { useState } from "react";
import { Badge, Button, Field, Note, Select, TableWrap, Td, Th, rowClass, toast } from "@/components/ui";
import { useProcAction } from "@/lib/procurement-hooks";
import type { PriceRow, PriceRowCheck, PriceRowStatus } from "@/lib/domain/contracts";
import type { PriceListCheck } from "@/lib/server/price-lists";
import type { SupplierView } from "@/lib/server/procurement";
import { fmtDate, fmtMoney, fmtPct } from "@/lib/util";

const STATUS: Record<PriceRowStatus, { label: string; tone: "pos" | "neutral" | "warn" | "neg" }> = {
  new: { label: "New price", tone: "neutral" },
  unchanged: { label: "Unchanged", tone: "neutral" },
  lower: { label: "Lower", tone: "pos" },
  higher: { label: "Higher", tone: "neutral" },
  alert: { label: "Price alert", tone: "warn" },
  error: { label: "Not saved", tone: "warn" },
};

/** Column names a price list may use, in English or German, matched without case or spaces. */
const COLUMNS: Record<keyof PriceRow, string[]> = {
  item: ["code", "item", "itemcode", "article", "artikel", "artikelnummer", "barcode", "ean", "product"],
  price: ["price", "unitprice", "preis", "netprice", "nettopreis"],
  from: ["from", "validfrom", "start", "gueltigab", "gültigab", "ab"],
  to: ["to", "validto", "until", "end", "gueltigbis", "gültigbis", "bis"],
};
const norm = (s: string) => s.toLowerCase().replace(/[\s_.-]/g, "");

/** Spreadsheet cells as text: dates stay dates (yyyy-mm-dd), numbers keep their decimals. */
async function readRows(file: File): Promise<{ rows: PriceRow[]; source: "xlsx" | "csv" } | { problem: string }> {
  if (file.size > 2 * 1024 * 1024) return { problem: "The file is larger than 2 MB. A price list is usually much smaller." };
  const XLSX = await import("xlsx");
  const csv = /\.csv$/i.test(file.name);
  const book = XLSX.read(await file.arrayBuffer(), { type: "array", cellDates: true, dense: true, ...(csv ? { raw: true } : {}) });
  const sheet = book.Sheets[book.SheetNames[0]];
  if (!sheet) return { problem: "The file has no sheet to read." };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: "" });
  const head = (grid[0] ?? []).map((h) => norm(String(h)));
  const at = Object.fromEntries((Object.keys(COLUMNS) as (keyof PriceRow)[]).map((k) => [k, head.findIndex((h) => COLUMNS[k].includes(h))])) as Record<keyof PriceRow, number>;
  const missing = (Object.keys(at) as (keyof PriceRow)[]).filter((k) => at[k] < 0);
  if (missing.length) return { problem: `The first row must name the columns. Missing: ${missing.map((m) => ({ item: "Code", price: "Price", from: "Valid from", to: "Valid to" })[m]).join(", ")}.` };
  // A date cell is the calendar day as shown in the sheet: local parts, so a time zone never moves it by a day.
  const day = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const cell = (v: unknown) => (v instanceof Date ? day(v) : String(v ?? "").trim());
  const rows = grid.slice(1).filter((r) => r.some((c) => cell(c))).map((r) => ({ item: cell(r[at.item]), price: cell(r[at.price]), from: cell(r[at.from]), to: cell(r[at.to]) }));
  if (!rows.length) return { problem: "The file has column names but no prices." };
  if (rows.length > 500) return { problem: "The file has more than 500 rows. Split it by supplier." };
  return { rows, source: csv ? "csv" : "xlsx" };
}

export function PriceImport({ pid, suppliers }: { pid: string; suppliers: SupplierView[] }) {
  const act = useProcAction();
  const [supplierId, setSupplierId] = useState(suppliers[0]?.id ?? "");
  const [file, setFile] = useState<{ name: string; rows: PriceRow[]; source: "xlsx" | "csv" } | null>(null);
  const [check, setCheck] = useState<PriceListCheck | null>(null);
  const [ref, setRef] = useState("");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const run = async (rows: PriceRow[], sup: string) => {
    const r = await act<{ check: PriceListCheck }>("/api/procurement", { action: "check_prices", propertyId: pid, supplierId: sup, rows });
    setCheck(r.check);
  };
  const pick = async (f: File | undefined) => {
    setProblem(null); setCheck(null); setFile(null);
    if (!f) return;
    setBusy(true);
    try {
      const read = await readRows(f);
      if ("problem" in read) { setProblem(read.problem); return; }
      setFile({ name: f.name, ...read });
      await run(read.rows, supplierId);
    } catch (e) {
      setProblem(e instanceof Error && e.message ? `The file could not be read: ${e.message}` : "The file could not be read. Save it as .xlsx or .csv and try again.");
    } finally { setBusy(false); }
  };
  const save = async () => {
    if (!file || !check) return;
    setBusy(true);
    try {
      const r = await act<{ saved: number; skipped: number; alerts: number }>("/api/procurement", { action: "save_prices", propertyId: pid, supplierId, rows: file.rows, ref, source: file.source });
      toast.done(`${r.saved} ${r.saved === 1 ? "price" : "prices"} saved for ${check.supplier}.${r.alerts ? ` ${r.alerts} price ${r.alerts === 1 ? "alert" : "alerts"} opened.` : ""}`);
      setFile(null); setCheck(null); setRef("");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The prices could not be saved.");
    } finally { setBusy(false); }
  };

  const toSave = check?.rows.filter((r) => r.status !== "error" && r.status !== "unchanged").length ?? 0;
  const money = (n: number | null) => (n === null ? "" : fmtMoney(n, check!.currency, { decimals: true }));
  const sorted = check ? [...check.rows].sort((a, b) => rank(a) - rank(b) || a.row - b.row) : [];
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Select label="Supplier" value={supplierId} onChange={(e) => { setSupplierId(e.target.value); setCheck(null); if (file) void run(file.rows, e.target.value).catch(() => undefined); }}>
          {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}{s.currency ? `, bills in ${s.currency}` : ""}</option>)}
        </Select>
        <div>
          <label htmlFor="price-file" className="mb-1.5 block text-[13px] font-medium text-graphite">Price list, Excel or CSV</label>
          <input id="price-file" type="file" accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv" disabled={busy} onChange={(e) => void pick(e.target.files?.[0])} className="block w-full text-sm text-graphite file:me-3 file:h-10 file:rounded-full file:border file:border-line file:bg-paper file:px-4 file:text-sm file:text-ink hover:file:bg-cloud" />
        </div>
        <Field label="Contract or price list name" value={ref} placeholder="Price list, next quarter" onChange={(e) => setRef(e.target.value)} maxLength={80} />
      </div>
      <p className="text-xs text-steel">Columns: Code (or item name, or barcode), Price per unit before VAT, Valid from, Valid to. The file is read in this browser and not uploaded.</p>
      {problem && <p role="alert" className="rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-ink">{problem}</p>}
      {check && (
        <>
          <TableWrap>
            <table className="w-full min-w-[760px] text-table">
              <thead><tr><Th>Row</Th><Th>Item</Th><Th align="right">{`Today (${check.currency})`}</Th><Th align="right">{`New (${check.currency})`}</Th><Th>Valid</Th><Th>Check</Th></tr></thead>
              <tbody>
                {sorted.map((r) => (
                  <tr key={r.row} className={rowClass}>
                    <Td className="num text-steel">{r.row}</Td>
                    <Td><span className="text-ink">{r.name ?? r.item}</span>{r.name && <span className="num block text-xs text-steel">{r.item}</span>}</Td>
                    <Td align="right" className="num text-graphite">{money(r.was)}</Td>
                    <Td align="right" className="num text-ink">{money(r.price)}{r.rise !== null && r.rise !== 0 && <span className="block text-xs text-steel">{`${r.rise > 0 ? "Up" : "Down"} ${fmtPct(Math.abs(r.rise), 1)}`}</span>}</Td>
                    <Td className="num text-graphite">{r.from && r.to ? `${fmtDate(r.from, true)} to ${fmtDate(r.to, true)}` : ""}</Td>
                    <Td><Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>{r.problem && <span className="mt-0.5 block text-xs text-steel">{r.problem}</span>}{r.status === "alert" && <span className="mt-0.5 block text-xs text-steel">{`Above the ${fmtPct(check.threshold, 0)} alert`}</span>}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableWrap>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="primary" disabled={busy || toSave === 0} onClick={save}>{toSave === 0 ? "Nothing to save" : `Save ${toSave} ${toSave === 1 ? "price" : "prices"}`}</Button>
            <button type="button" className="text-sm text-steel underline-offset-2 hover:underline" onClick={() => { setFile(null); setCheck(null); }}>Cancel</button>
          </div>
          <Note>Rows marked Not saved are left out. Each price applies from its first day, and the price before it ends the day before. Saved in the audit log with your name.</Note>
        </>
      )}
    </div>
  );
}

const rank = (r: PriceRowCheck) => ({ error: 0, alert: 1, higher: 2, new: 3, lower: 4, unchanged: 5 })[r.status];
