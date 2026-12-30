import { NextResponse } from "next/server";
import { queryCatalogPage } from "@/lib/catalog/locale-query";
import { parseFoodScope } from "@/lib/catalog/scope";
import { parseBookLanguage } from "@/lib/book-sort";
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

  const ids = url.searchParams.get("ids");
  const search: SearchState = {
    query,
    filters,
    photoOnly: url.searchParams.get("photo") === "1",
    photoOpen: url.searchParams.get("photo") === "open",
    fruitLikely: url.searchParams.get("fruit") === "1",
    speciesIds: ids ? ids.split(",").filter(Boolean) : undefined,
    traitMode: url.searchParams.get("traits") === "strict" ? "strict" : "resilient",
    hideExcluded: true,
    reviewOnly: url.searchParams.get("reviewOnly") === "1",
    mediaRefreshOnly: url.searchParams.get("mediaRefreshOnly") === "1",
    coreOnly: url.searchParams.get("coreOnly") === "1",
  };

  const started = Date.now();
  const locale = parseBookLanguage(
    url.searchParams.get("locale") ?? url.searchParams.get("lang"),
  );
  try {
    const result = await queryCatalogPage(
      {
        scope,
        search,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 24,
      },
      locale,
    );
    console.info(
      `[catalog-search] q=${JSON.stringify(query)} scope=${scope} locale=${locale} hits=${result.items.length}/${result.total} ${Date.now() - started}ms`,
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.info(
      `[catalog-search] q=${JSON.stringify(query)} error ${Date.now() - started}ms`,
    );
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
      photoOnly?: boolean;
      photoOpen?: boolean;
      fruitLikely?: boolean;
      speciesIds?: string[];
      traitMode?: "resilient" | "strict";
      hideExcluded?: boolean;
      reviewOnly?: boolean;
      mediaRefreshOnly?: boolean;
      coreOnly?: boolean;
      page?: number;
      pageSize?: number;
      language?: string;
      locale?: string;
    };
    const started = Date.now();
    const locale = parseBookLanguage(body.locale ?? body.language);
    const result = await queryCatalogPage(
      {
        scope: parseFoodScope(body.scope ?? null),
        search: {
          query: body.query ?? "",
          filters: body.filters ?? {},
          photoOnly: Boolean(body.photoOnly),
          photoOpen: Boolean(body.photoOpen),
          fruitLikely: Boolean(body.fruitLikely),
          speciesIds: Array.isArray(body.speciesIds) ? body.speciesIds : undefined,
          traitMode: body.traitMode === "strict" ? "strict" : "resilient",
          hideExcluded: true,
          reviewOnly: Boolean(body.reviewOnly),
          mediaRefreshOnly: Boolean(body.mediaRefreshOnly),
          coreOnly: Boolean(body.coreOnly),
        },
        page: body.page ?? 1,
        pageSize: body.pageSize ?? 24,
      },
      locale,
    );
    console.info(
      `[catalog-search] q=${JSON.stringify(body.query ?? "")} scope=${body.scope ?? "fruits"} locale=${locale} hits=${result.items.length}/${result.total} ${Date.now() - started}ms`,
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
