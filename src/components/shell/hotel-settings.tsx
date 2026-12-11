"use client";
// Settings > Hotel, for the hotel's admins (hotel.settings): country, currency, VAT, time zone, date and number format.
// Every amount, figure and date in the hotel follows them. Picking a country fills in that country's standard settings,
// which the admin checks before saving. The currency is fixed once the hotel has records.
import { useState } from "react";
import { Button, Field, Note, Panel, Select, Skeleton, toast } from "@/components/ui";
import { api } from "@/lib/api";
import { propertyById } from "@/lib/data/catalog";
import { allowedProperties } from "@/lib/domain/access";
import { COUNTRIES, type HotelLocal } from "@/lib/domain/hotel-local";
import { hotelsByRegion } from "@/lib/domain/orgs";
import { useApi, useUser, useView } from "@/lib/hooks";
import type { HotelLocalView } from "@/lib/server/hotel-local";
import { fmtDate } from "@/lib/util";
import { personName } from "@/lib/hooks";

/** VAT is typed as a percentage with up to one decimal: 7, 19, 5.5. */
const asPct = (v: number) => String(Math.round(v * 1000) / 10);

export function HotelSettings() {
  const user = useUser()!;
  const { propertyId: inView } = useView();
  const hotels = allowedProperties(user);
  const [picked, setPicked] = useState<string | null>(null);
  const propertyId = picked ?? inView ?? hotels[0];
  const [version, setVersion] = useState(0);
  const { data } = useApi<HotelLocalView>(propertyId ? `/api/hotel-settings?propertyId=${propertyId}&v=${version}` : null);
  const [draft, setDraft] = useState<{ for: string; local: HotelLocal; vat: Record<string, string>; rates?: Record<string, string> } | null>(null);
  const [saving, setSaving] = useState(false);

  if (!propertyId) return null;
  if (!data) return <Panel id="hotel" title="Hotel"><Skeleton className="h-32 w-full" /></Panel>;
  const own = draft?.for === propertyId ? draft : null;
  const local = own?.local ?? data.local;
  const vat = own?.vat ?? Object.fromEntries(Object.entries(data.local.vat).map(([k, v]) => [k, asPct(v)]));
  const rates = own?.rates ?? Object.fromEntries(data.rates.map((r) => [r.from, r.rate]));
  const edit = (next: Partial<HotelLocal>, nextVat = vat, nextRates = rates) => setDraft({ for: propertyId, local: { ...local, ...next }, vat: nextVat, rates: nextRates });
  const badRate = (v: string) => !/^\d{1,7}(\.\d{1,6})?$/.test(v.trim()) || Number(v) <= 0;
  const country = (code: string) => {
    const c = COUNTRIES[code];
    edit({ country: code, timeZone: c.timeZone, dateFormat: c.dateFormat, numberFormat: c.numberFormat, ...(data.currencyLocked ? {} : { currency: c.currency }) }, Object.fromEntries(Object.entries(c.vat).map(([k, v]) => [k, asPct(v)])));
  };
  const vatNumbers = Object.fromEntries(Object.entries(vat).map(([k, v]) => [k, Number(v) / 100]));
  const badVat = Object.values(vat).some((v) => v.trim() === "" || !(Number(v) >= 0 && Number(v) <= 50));
  const ratesChanged = data.rates.some((r) => Number(rates[r.from]) !== Number(r.rate));
  const changed = !!own && (ratesChanged || JSON.stringify({ ...local, vat: vatNumbers }) !== JSON.stringify({ ...data.local, vat: data.local.vat }));
  const decimals = data.options.currencies.find((c) => c.value === local.currency)?.decimals ?? 2;

  const save = async () => {
    setSaving(true);
    try {
      await api("/api/hotel-settings", { method: "POST", body: { propertyId, ...local, vat: vatNumbers, rates } });
      toast.done(`${data.hotel} saved. Amounts, figures and dates follow the new settings.`);
      setDraft(null);
      setVersion((v) => v + 1);
      window.dispatchEvent(new Event("tyll:hotel-local"));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The settings could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Panel id="hotel" className="scroll-mt-24" title="Hotel" description={`${data.hotel}. Every amount, figure and date in this hotel follows these settings.`}>
      <div className="grid gap-4 text-sm sm:grid-cols-2 xl:grid-cols-3">
        {hotels.length > 1 && (
          <Select label="Hotel" value={propertyId} onChange={(e) => { setPicked(e.target.value); setDraft(null); }}>
            {hotelsByRegion(hotels).map((g) => g.region
              ? <optgroup key={g.region.id} label={g.region.name}>{g.hotels.map((h) => <option key={h} value={h}>{propertyById[h].name}</option>)}</optgroup>
              : g.hotels.map((h) => <option key={h} value={h}>{propertyById[h].name}</option>))}
          </Select>
        )}
        <Select label="Country" value={local.country} disabled={!data.mayChange} onChange={(e) => country(e.target.value)}>
          {data.options.countries.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </Select>
        <div>
          <Select label="Currency" value={local.currency} disabled={!data.mayChange || data.currencyLocked} onChange={(e) => edit({ currency: e.target.value as HotelLocal["currency"] })}>
            {data.options.currencies.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
          </Select>
          <p className="mt-1 text-xs text-steel">{`${decimals} decimals.`}{data.currencyLocked ? " Fixed once the hotel has records." : ""}</p>
        </div>
        <Select label="Time zone" value={local.timeZone} disabled={!data.mayChange} onChange={(e) => edit({ timeZone: e.target.value })}>
          {data.options.timeZones.map((z) => <option key={z} value={z}>{z.replace("_", " ")}</option>)}
        </Select>
        <Select label="Dates" value={local.dateFormat} disabled={!data.mayChange} onChange={(e) => edit({ dateFormat: e.target.value as HotelLocal["dateFormat"] })}>
          {data.options.dateFormats.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </Select>
        <Select label="Numbers" value={local.numberFormat} disabled={!data.mayChange} onChange={(e) => edit({ numberFormat: e.target.value as HotelLocal["numberFormat"] })}>
          {data.options.numberFormats.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
        </Select>
      </div>
      <h3 className="mt-6 text-[13px] font-medium text-ink">{`VAT on purchases, ${COUNTRIES[local.country] ? `${COUNTRIES[local.country].name}, ${COUNTRIES[local.country].vatName}` : data.vatLabel}`}</h3>
      <div className="mt-2 flex flex-wrap items-start gap-3">
        {data.options.areas.map((a) => (
          <Field key={a.id} label={a.name} type="number" inputMode="decimal" min={0} max={50} step={0.5} suffix="%" className="w-32" disabled={!data.mayChange}
            value={vat[a.id]} onChange={(e) => edit({}, { ...vat, [a.id]: e.target.value })} error={vat[a.id].trim() === "" || !(Number(vat[a.id]) >= 0 && Number(vat[a.id]) <= 50) ? "0 to 50" : undefined} />
        ))}
      </div>
      <p className="mt-2 text-xs text-steel">Used on every new purchase order and invoice check. Catalogue lines on the standard rate follow a change; a line given its own rate keeps it.</p>
      {data.rates.length > 0 && (
        <>
          <h3 className="mt-6 text-[13px] font-medium text-ink">Exchange rates</h3>
          <div className="mt-2 flex flex-wrap items-start gap-3">
            {data.rates.map((r) => (
              <div key={r.from} className="w-56">
                <Field label={`1 ${r.from} in ${r.to}`} inputMode="decimal" disabled={!data.mayChange} value={rates[r.from]} onChange={(e) => edit({}, vat, { ...rates, [r.from]: e.target.value })} error={badRate(rates[r.from]) ? "A number above 0" : undefined} />
                <p className="mt-1 text-xs text-steel">{`${r.usedFor}. ${r.source}, ${fmtDate(r.date)}.`}</p>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-steel">Set by finance, never a live feed. Each order keeps the rate and date it was made with; a new rate applies to new orders.</p>
        </>
      )}
      {data.mayChange && changed && (
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={save} disabled={saving || badVat || Object.values(rates).some(badRate)}>Save hotel settings</Button>
          <button type="button" className="text-sm text-steel underline-offset-2 hover:underline" onClick={() => setDraft(null)}>Undo changes</button>
        </div>
      )}
      {!data.mayChange && <Note className="mt-4">The general manager, the financial controller or the owner changes these.</Note>}
      {data.saved && <p className="mt-3 text-xs text-steel">{`Last changed by ${personName(data.saved.by)} on ${fmtDate(data.saved.at.slice(0, 10))} at ${data.saved.at.slice(11, 16)}.`}</p>}
    </Panel>
  );
}
