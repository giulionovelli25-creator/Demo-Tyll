"use client";
// Meal with no drink: food bills for two or more guests with no drink billed, last 7 days. A possible drink sale, not a
// loss. The waiter is never named here; coaching by person stays on Drinks per guest by waiter.
import Link from "next/link";
import { useState } from "react";
import { Section } from "@/components/disclosure";
import { EmptyState, Note, TableWrap, Td, Th, rowClass, textLink } from "@/components/ui";
import { outletById } from "@/lib/data/catalog";
import { can } from "@/lib/domain/access";
import { useApi, useView } from "@/lib/hooks";
import type { MealNoDrinkOut } from "@/lib/server/meal-no-drink";
import { fmtDate, fmtMoney } from "@/lib/util";

const TOP = 5;

export const useMealNoDrink = (on = true) => useApi<MealNoDrinkOut>(on ? "/api/money/meal-no-drink" : null).data ?? undefined;

/** Closed by default: a chance to sell, not a loss. `open` opens it, for the link from the rules. */
export function MealNoDrink({ open }: { open?: boolean }) {
  const data = useMealNoDrink();
  const { user } = useView();
  const [all, setAll] = useState(false);
  const money = (n: number) => fmtMoney(n, "EUR");
  if (!data) return null;
  const shown = all ? data.cases : data.cases.slice(0, TOP);
  return (
    <Section id="flags.nodrink" forceOpen={open} flush title="Meal with no drink" summary={data.tables ? `${data.tables} food tables for two or more with no drink, about ${money(data.total)} possible, an estimate.` : "Every table for two or more had a drink."}>
      {data.cases.length === 0 ? <div className="p-6"><EmptyState title="Every table for two or more had a drink">Nothing to follow up this week.</EmptyState></div> : (
        <>
          <p className="px-4 pt-4 text-[13px] text-steel sm:px-6">{`${fmtDate(data.from)} to ${fmtDate(data.to)}. A chance to offer a drink, not a loss.`}</p>
          <div className="pt-3">
            <TableWrap>
              <table className="w-full min-w-[760px] text-table">
                <thead><tr><Th>When</Th><Th>Outlet and table</Th><Th align="right">Guests</Th><Th>Food billed</Th><Th align="right">Food</Th><Th align="right">Possible drink sale</Th></tr></thead>
                <tbody>
                  {shown.map((c) => (
                    <tr key={c.orderId} className={rowClass}>
                      <Td className="whitespace-nowrap">{fmtDate(c.date, true)}<span className="block text-xs text-steel">{c.time}</span></Td>
                      <Td>{outletById[c.outletId]?.name}<span className="block text-xs text-steel">{/^table/i.test(c.table) ? c.table : `Table ${c.table}`}</span></Td>
                      <Td align="right">{c.guests}</Td>
                      <Td className="max-w-[260px] text-graphite">{c.food.join(", ")}</Td>
                      <Td align="right">{money(c.foodValue)}</Td>
                      <Td align="right" className="font-medium text-ink">{money(c.possible)}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TableWrap>
          </div>
          {data.cases.length > TOP && <p className="border-t border-hair px-4 py-3 sm:px-6"><button type="button" onClick={() => setAll((v) => !v)} className={textLink}>{all ? "Show the first five" : `Show all ${data.cases.length} tables`}</button></p>}
        </>
      )}
      <Note className="px-6 py-4">
        Possible drink sales are an estimate. No waiter is named here.
        {can(user, "waiters.view") && <> <Link prefetch={false} href="/money?tab=waiters" className={textLink}>Drinks per guest by waiter</Link></>}
      </Note>
    </Section>
  );
}
