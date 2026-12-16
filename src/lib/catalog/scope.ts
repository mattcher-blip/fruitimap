/**
 * Nahrungspflanzen-Scope:
 * - fruits (Default): used_parts enthält fruit/fruits
 * - all: alle Nahrungspflanzen in der Katalog-DB
 */

export type FoodScope = "fruits" | "all";

/** Anzeige-Fallback laut WCFP-Gesamtzahl, wenn Live-Count noch fehlt. */
export const ALL_FOOD_PLANTS_FALLBACK_COUNT = 23801;

export const FRUIT_USED_PARTS = ["fruit", "fruits"] as const;

export function isFoodScope(value: unknown): value is FoodScope {
  return value === "fruits" || value === "all";
}

export function parseFoodScope(value: string | null | undefined): FoodScope {
  return value === "all" ? "all" : "fruits";
}

export function formatCount(n: number): string {
  return new Intl.NumberFormat("de-DE").format(n);
}

export function allFoodPlantsLabel(count: number | null | undefined): string {
  const n =
    typeof count === "number" && Number.isFinite(count) && count > 0
      ? count
      : ALL_FOOD_PLANTS_FALLBACK_COUNT;
  return `Alle Nahrungspflanzen (${formatCount(n)})`;
}
