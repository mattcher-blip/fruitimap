import { NextResponse } from "next/server";
import { searchCatalog } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";
import type { FilterKey, FilterValue, SearchState } from "@/lib/filters";

export const dynamic = "force-dynamic";

function parseFilters(raw: string | null): SearchState["filters"] {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, FilterValue>;
    return parsed;
  } catch {
    return {};
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const scope = parseFoodScope(url.searchParams.get("scope"));
  const query = url.searchParams.get("q") ?? "";
  const page = Number(url.searchParams.get("page") ?? "1");
  const pageSize = Number(url.searchParams.get("pageSize") ?? "24");
  const filters = parseFilters(url.searchParams.get("filters"));

  const search: SearchState = { query, filters };

  try {
    const result = await searchCatalog({
      scope,
      search,
      page: Number.isFinite(page) ? page : 1,
      pageSize: Number.isFinite(pageSize) ? pageSize : 24,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** Optional POST for große Filter-Payloads */
export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      scope?: string;
      query?: string;
      filters?: Record<FilterKey, FilterValue>;
      page?: number;
      pageSize?: number;
    };
    const result = await searchCatalog({
      scope: parseFoodScope(body.scope ?? null),
      search: { query: body.query ?? "", filters: body.filters ?? {} },
      page: body.page ?? 1,
      pageSize: body.pageSize ?? 24,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
