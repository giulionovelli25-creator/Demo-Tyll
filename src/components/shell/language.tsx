"use client";
import { Languages } from "lucide-react";
import { useEffect, useState } from "react";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { MIX_LABELS } from "@/lib/domain/till-rules";
import { INGREDIENTS, MENU_ITEMS, OUTLETS, PROPERTIES, STAFF, SUPPLIERS, USERS } from "@/lib/data/catalog";
import { HISTORY_EXPENSES } from "@/lib/data/finance-rules";
import { startTranslating } from "@/lib/i18n/dom";
import { HotelFormatter } from "@/lib/i18n/hotel-format";
import type { DisplayFormat } from "@/lib/domain/hotel-local";
import { clampScope, scopeOutlets } from "@/lib/domain/access";
import { outletById, userById } from "@/lib/data/catalog";
import { useDemo } from "@/lib/store";
import { api } from "@/lib/api";
import { DEMO_TODAY, setFxRates, setHotelTimeZones } from "@/lib/util";
import type { FxRate } from "@/lib/domain/money";
import { LANGS, Translator, type Lang, type Messages } from "@/lib/i18n/translate";
import { POUR_SKUS } from "@/lib/domain/pour";
import { ORGS } from "@/lib/domain/orgs";
import { DEMO_GROUP_SUPPLIER_NAMES } from "@/lib/data/demo-group";

export const useLanguage = create<{ lang: Lang; set(lang: Lang): void }>()(
  persist((set) => ({ lang: "en" as Lang, set: (lang) => set({ lang }) }), { name: "tyll-lang-v1" }),
);

const ready = () => document.documentElement.removeAttribute("data-translating");

/**
 * The number and date format of the hotel in view (Settings > Hotel), or null where the hotel keeps the language's own,
 * as Lisbon does, or where several hotels are in view at once.
 */
function useHotelFormat(): DisplayFormat | null {
  const userId = useDemo((s) => s.userId);
  const scope = useDemo((s) => s.scope);
  const [formats, setFormats] = useState<{ userId: string; map: Record<string, DisplayFormat | null> } | null>(null);
  useEffect(() => {
    if (!userId) return;
    let live = true;
    const load = () => api<{ formats: Record<string, DisplayFormat | null>; rates?: FxRate[]; timeZones?: Record<string, string> }>("/api/hotel-settings").then((r) => {
      if (r.timeZones) setHotelTimeZones(r.timeZones);
      // The group's saved exchange rates, for views across its hotels (see fxRate).
      if (r.rates?.length) setFxRates(r.rates);
      if (live) setFormats({ userId, map: r.formats });
    }).catch(() => undefined);
    load();
    window.addEventListener("tyll:hotel-local", load);
    return () => { live = false; window.removeEventListener("tyll:hotel-local", load); };
  }, [userId]);
  const user = userId ? userById[userId] : null;
  if (!user || formats?.userId !== userId) return null;
  const hotels = [...new Set(scopeOutlets(user, clampScope(user, scope)).map((o) => outletById[o].propertyId))];
  return hotels.length === 1 ? formats.map[hotels[0]] ?? null : null;
}

/** Follows the chosen language for the whole app: text, reading direction and page language. */
export function LanguageLayer() {
  const lang = useLanguage((s) => s.lang);
  const format = useHotelFormat();
  const formatKey = JSON.stringify(format);
  useEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dir = lang === "ar" ? "rtl" : "ltr";
    const hotel = JSON.parse(formatKey) as DisplayFormat | null;
    if (lang === "en") {
      ready();
      // In English only a hotel with its own format changes anything: its amounts, figures and dates.
      return hotel ? startTranslating(document.body, new HotelFormatter(hotel, DEMO_TODAY)) : undefined;
    }
    let stop: (() => void) | undefined;
    let cancelled = false;
    import("@/lib/i18n/messages.json").then((m) => {
      if (cancelled) return;
      const translator = new Translator(lang, m.default as unknown as Messages, {
        // The bottle labels of Over pouring, empty bottle scans and the till rule check read like items in a sentence.
        items: [...INGREDIENTS, ...MENU_ITEMS, ...POUR_SKUS, ...MIX_LABELS].map((x) => x.name),
        // Hotel groups and the demo group's own suppliers are names too, so one sentence serves every group.
        names: [...[...OUTLETS, ...PROPERTIES, ...SUPPLIERS, ...STAFF, ...USERS, ...ORGS].map((x) => x.name), ...HISTORY_EXPENSES.map((x) => x.supplier), ...Object.values(DEMO_GROUP_SUPPLIER_NAMES)],
      }, hotel, DEMO_TODAY);
      (window as unknown as { __tyllMissing?: Set<string> }).__tyllMissing = translator.missing;
      stop = startTranslating(document.body, translator);
      ready();
    }).catch(ready);
    return () => { cancelled = true; stop?.(); };
  }, [lang, formatKey]);
  return null;
}

/** The language picker in the top bar. Each language is named in its own words. */
export function LanguagePicker() {
  const lang = useLanguage((s) => s.lang);
  const set = useLanguage((s) => s.set);
  return (
    <label translate="no" className="relative flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-[13px] font-medium text-graphite transition-colors duration-150 ease-tyll focus-within:ring-2 focus-within:ring-accent hover:bg-mist">
      <Languages size={17} aria-hidden />
      <span aria-hidden>{LANGS.find((l) => l.id === lang)?.code}</span>
      <select aria-label="Language" value={lang} onChange={(e) => set(e.target.value as Lang)} className="absolute inset-0 cursor-pointer opacity-0">
        {LANGS.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
      </select>
    </label>
  );
}
