import { NextResponse } from "next/server";
import { searchSpots } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";
import type { FilterValue, SearchState } from "@/lib/filters";

export const dynamic = "force-dynamic";

function parseFilters(raw: string | null): SearchState["filters"] {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, FilterValue>;
  } catch {
    return {};
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  try {
    const result = await searchSpots({
      scope: parseFoodScope(url.searchParams.get("scope")),
      search: {
        query: url.searchParams.get("q") ?? "",
        filters: parseFilters(url.searchParams.get("filters")),
        photoOnly: url.searchParams.get("photo") === "1",
        photoOpen: url.searchParams.get("photo") === "open",
        fruitLikely: url.searchParams.get("fruit") === "1",
        speciesIds: url.searchParams.get("ids")
          ? url.searchParams.get("ids")!.split(",").filter(Boolean)
          : undefined,
        traitMode: url.searchParams.get("traits") === "strict" ? "strict" : "resilient",
        hideExcluded: true,
      },
      page: Number(url.searchParams.get("page") ?? "1"),
      pageSize: Number(url.searchParams.get("pageSize") ?? "80"),
      speciesId: url.searchParams.get("species"),
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
