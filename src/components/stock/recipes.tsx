"use client";
import Link from "next/link";
import { Camera, ChevronDown } from "lucide-react";
import { useState } from "react";
import { Badge, Delta, Note, Panel, Skeleton, TableWrap, Tabs, Td, Th, cn, rowClass, textLink } from "@/components/ui";
import { MoreDetail } from "@/components/disclosure";
import { can, homeHotel } from "@/lib/domain/access";
import { MenuPhotoDrawer } from "./menu-photo";
import { RecipePhotoDrawer } from "./recipe-photo";
import { useRouter, useSearchParams } from "next/navigation";
import { MENU_ITEMS, ingredientById, propertyById } from "@/lib/data/catalog";
import { hotelPriceAt, ingredientCostIn, itemCostAt, recipeBreakdown } from "@/lib/domain/pricing";
import { useCtx, useView } from "@/lib/hooks";
import { DATA_START, DEMO_TODAY, fmtMoney, fmtPct, fmtQty } from "@/lib/util";
import { MenuSyncLine, Modifiers, NewDishes, useMenu } from "./menu-sync";
import { IngredientPrices, useIngredientPrices } from "./ingredient-prices";


const VIEWS = ["recipes", "new", "prices", "modifiers"] as const;
type View = (typeof VIEWS)[number];

export function Recipes() {
  const ctx = useCtx();
  const { user, propertyId } = useView();
  // The hotel in view, or the person's own hotel when all hotels are chosen. Every price and cost is in its currency.
  const hotel = propertyId ?? homeHotel(user);
  const factor = propertyById[hotel].costFactor;
  const aed = (n: number) => fmtMoney(n, propertyById[hotel].currency, { decimals: true });
  const params = useSearchParams();
  const mayMenu = can(user, "menu.update");
  const [menuPhoto, setMenuPhoto] = useState(params.get("scan") === "menu" && mayMenu);
  const mayRecipe = can(user, "prep.plan") || can(user, "stock.editPrices");
  const [recipePhoto, setRecipePhoto] = useState<string | null>(params.get("scan") === "recipe" && mayRecipe ? "" : null);
  const router = useRouter();
  const [open, setOpen] = useState<string | null>("burger");
  const { menu } = useMenu();
  const recipes = MENU_ITEMS.filter((m) => m.recipe && !menu?.archived[m.id]);
  // A margin alert from a confirmed price rise marks its dish: the margin before and after at the new price.
  const alertOf = (id: string) => menu?.marginAlerts.find((a) => a.itemId === id);
  // The till's price where the morning sync found a change; otherwise the group list price.
  const priceOf = (id: string) => menu?.prices[id] ?? hotelPriceAt(id, hotel, DEMO_TODAY);
  // Ingredient prices: an override where one is set, else the weighted average of approved supplier invoices.
  const prices = useIngredientPrices();
  const unit = (g: string) => ctx.overrides.find((o) => o.id === g)?.value ?? prices?.prices.find((p) => p.ingredientId === g)?.wac ?? ingredientCostIn(g, hotel, DEMO_TODAY, ctx.overrides);

  // One part at a time: the recipes, the new dishes from the till, ingredient prices and modifiers. The address keeps the
  // part (&view=), so the chef's alert opens straight on the new dishes.
  const asked = params.get("view");
  const [picked, setPicked] = useState<View | null>(null);
  const waiting = menu?.newDishes.filter((d) => d.status === "needs_recipe").length ?? 0;
  const view: View = picked ?? (VIEWS.includes(asked as View) ? (asked as View) : "recipes");
  const choose = (v: View) => { setPicked(v); const q = new URLSearchParams(params.toString()); q.set("view", v); router.replace(`/stock?${q.toString()}`, { scroll: false }); };

  return (
    <div className="space-y-5">
    {menu && <MenuSyncLine menu={menu} onNewDishes={() => choose("new")} />}
    {(mayMenu || mayRecipe) && (
      <div className="flex flex-wrap gap-x-6 gap-y-1">
        {mayMenu && <button type="button" data-action="menu-photo" className={textLink} onClick={() => setMenuPhoto(true)}><Camera size={15} aria-hidden /> Update menu from photo</button>}
        {mayRecipe && <button type="button" className={textLink} onClick={() => setRecipePhoto("")}><Camera size={15} aria-hidden /> Add recipe from photo</button>}
      </div>
    )}
    {menuPhoto && <MenuPhotoDrawer onClose={() => setMenuPhoto(false)} />}
    {recipePhoto !== null && <RecipePhotoDrawer target={recipePhoto ? `dish:${recipePhoto}` : undefined} onClose={() => setRecipePhoto(null)} />}
    <Tabs value={view} onChange={choose} tabs={[
      { value: "recipes", label: "Recipes" },
      { value: "new", label: "New dishes", ...(waiting ? { count: waiting } : {}) },
      { value: "prices", label: "Ingredient prices" },
      { value: "modifiers", label: "Modifiers" },
    ]} />
    {view === "new" && (menu ? <NewDishes menu={menu} unit={unit} onPhoto={mayRecipe ? (id) => setRecipePhoto(id) : undefined} /> : <Skeleton className="h-48 w-full" />)}
    {view === "prices" && <IngredientPrices />}
    {view === "modifiers" && (menu ? <Modifiers menu={menu} /> : <Skeleton className="h-48 w-full" />)}
    {view === "recipes" && (
    <div>
      <Panel title="Recipes for the top 20 items" description="Cost per portion against the selling price." flush>
        <TableWrap>
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr><Th>Item</Th><Th align="right">Recipe cost</Th><Th align="right">Selling price</Th><Th align="right">Gross profit</Th><Th align="right">Margin</Th><Th align="right">Cost change</Th></tr></thead>
            <tbody>
              {recipes.map((item) => {
                const cost = (item.recipe ?? []).reduce((t, l) => t + l.qty * unit(l.ingredientId), 0);
                const start = itemCostAt(item.id, DATA_START, ctx.overrides) * factor;
                const price = priceOf(item.id);
                const isOpen = open === item.id;
                const lines = recipeBreakdown(item, DEMO_TODAY, ctx.overrides).map((l) => ({ ...l, unitCost: unit(l.ingredientId), cost: l.qty * unit(l.ingredientId) }));
                return [
                  <tr key={item.id} className={cn(rowClass, "cursor-pointer", isOpen && "bg-cloud")} onClick={() => setOpen(isOpen ? null : item.id)}>
                    <Td>
                      <button type="button" aria-expanded={isOpen} className="flex items-center gap-2 text-start text-ink" onClick={(e) => { e.stopPropagation(); setOpen(isOpen ? null : item.id); }}>
                        <ChevronDown size={15} className={cn("shrink-0 text-steel transition-transform duration-200 ease-tyll", isOpen && "rotate-180")} aria-hidden />
                        {menu?.names[item.id] ?? item.name}
                      </button>
                    </Td>
                    <Td align="right">{aed(cost)}</Td>
                    <Td align="right">{aed(price)}{menu?.prices[item.id] !== undefined && <span className="block text-[11px] text-steel">from Simphony</span>}</Td>
                    <Td align="right">{aed(price - cost)}</Td>
                    <Td align="right" className="text-ink">
                      {fmtPct((price - cost) / price)}
                      {alertOf(item.id) && (
                        <Link href={`/alerts?margin=${encodeURIComponent(alertOf(item.id)!.id)}`} prefetch={false} onClick={(e) => e.stopPropagation()} className="mt-1 flex justify-end">
                          <Badge tone={alertOf(item.id)!.status === "open" ? "warn" : "neutral"}>{alertOf(item.id)!.status === "open" ? `New price: ${fmtPct(alertOf(item.id)!.marginBefore)} to ${fmtPct(alertOf(item.id)!.marginAfter)}` : `Decided: ${alertOf(item.id)!.decision}`}</Badge>
                        </Link>
                      )}
                    </Td>
                    <Td align="right">{Math.abs(cost / start - 1) < 0.0005 ? <span className="text-xs text-fog">none</span> : <Delta value={cost / start - 1} goodWhen="down" />}</Td>
                  </tr>,
                  isOpen && (
                    <tr key={`${item.id}-detail`} className="border-t border-hair bg-cloud">
                      <td colSpan={6} className="px-6 pb-5 pt-1">
                        <ul className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">
                          {lines.map((l) => {
                            const g = ingredientById[l.ingredientId];
                            return (
                              <li key={l.ingredientId} className="num flex justify-between gap-3 border-b border-hair py-1.5 text-[13px]">
                                <span className="text-graphite">{g.name}, {fmtQty(l.qty, g.unit)} <span className="text-steel">at {aed(l.unitCost)} per {g.unit === "each" ? "unit" : g.unit === "l" ? "L" : g.unit}</span></span>
                                <span className="text-ink">{aed(l.cost)}</span>
                              </li>
                            );
                          })}
                        </ul>
                        {(() => {
                          const found = lines.filter((l) => menu?.allergens[l.ingredientId]);
                          return found.length > 0 && (
                            <p className="mt-3 text-[13px] text-graphite"><span className="font-medium text-ink">Allergens from supplier labels:</span> {found.map((l) => `${menu!.allergens[l.ingredientId].allergens.join(", ")} (${ingredientById[l.ingredientId].name}, batch ${menu!.allergens[l.ingredientId].batch ?? "unknown"})`).join("; ")}.</p>
                          );
                        })()}
                        <Link href={`/menu/${item.id}`} className="mt-3 inline-block text-[13px] text-steel underline underline-offset-4 hover:text-ink">See sales, margin by outlet and orders</Link>
                      </td>
                    </tr>
                  ),
                ];
              })}
            </tbody>
          </table>
        </TableWrap>
        <MoreDetail label="How this is worked out" className="px-6 py-4">
          <Note>Cost per portion at today&apos;s ingredient prices, valued at weighted average cost from supplier invoices.</Note>
          <Note>Shown in the group price list (euros). Each outlet applies its own price level and each property its own cost level, which Menu performance on the Overview takes into account. The other six menu items use a standard cost until their recipes are built.</Note>
        </MoreDetail>
      </Panel>
    </div>
    )}
    </div>
  );
}
