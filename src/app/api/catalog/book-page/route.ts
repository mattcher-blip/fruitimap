import { NextResponse } from "next/server";
import { getBookPageByNumber } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";
import type { FilterKey, FilterValue } from "@/lib/filters";
import { parseBookLanguage, parseBookSort } from "@/lib/book-sort";

export const dynamic = "force-dynamic";

function parseFilters(raw: string | null): Record<FilterKey, FilterValue> | undefined {
  if (!raw) return undefined;
  try {
    return JSON.parse(raw) as Record<FilterKey, FilterValue>;
  } catch {
    return undefined;
  }
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const fruitLeaf = url.searchParams.get("scope") !== "all";
  const hasStream =
    url.searchParams.has("q") ||
    url.searchParams.has("filters") ||
    url.searchParams.has("photo") ||
    url.searchParams.has("ids") ||
    url.searchParams.has("traits") ||
    url.searchParams.has("stream");
  try {
    const ids = url.searchParams.get("ids");
    const result = await getBookPageByNumber(
      Number.isFinite(page) ? page : 1,
      fruitLeaf,
      undefined,
      hasStream
        ? {
            scope: parseFoodScope(url.searchParams.get("scope")),
            search: {
              query: url.searchParams.get("q") ?? "",
              filters: parseFilters(url.searchParams.get("filters")) ?? {},
              photoOnly: url.searchParams.get("photo") === "1",
              photoOpen: url.searchParams.get("photo") === "open",
              fruitLikely: url.searchParams.get("fruit") === "1",
              speciesIds: ids ? ids.split(",").filter(Boolean) : undefined,
              traitMode:
                url.searchParams.get("traits") === "strict" ? "strict" : "resilient",
              hideExcluded: true,
              reviewOnly: url.searchParams.get("reviewOnly") === "1",
              mediaRefreshOnly: url.searchParams.get("mediaRefreshOnly") === "1",
              coreOnly: url.searchParams.get("coreOnly") === "1",
            },
            sort: parseBookSort(url.searchParams.get("sort")),
            language: parseBookLanguage(url.searchParams.get("lang")),
          }
        : {
            scope: fruitLeaf ? "fruits" : "all",
            search: {
              query: "",
              filters: {},
              traitMode: "resilient",
              hideExcluded: true,
              reviewOnly: false,
              mediaRefreshOnly: false,
              coreOnly: false,
            },
            sort: parseBookSort(url.searchParams.get("sort")),
            language: parseBookLanguage(url.searchParams.get("lang")),
          },
    );
    if (!result) {
      return NextResponse.json({ error: "Seite nicht gefunden" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      page?: number;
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
      sort?: string;
      language?: string;
    };
    const page = Number(body.page ?? 1);
    const result = await getBookPageByNumber(
      Number.isFinite(page) ? page : 1,
      body.scope !== "all",
      undefined,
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
        sort: parseBookSort(body.sort),
        language: parseBookLanguage(body.language),
      },
    );
    if (!result) {
      return NextResponse.json({ error: "Seite nicht gefunden" }, { status: 404 });
    }
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
