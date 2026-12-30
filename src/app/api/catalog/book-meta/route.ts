import { NextResponse } from "next/server";
import { getBookLeafMetaForSearch } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";
import type { FilterKey, FilterValue } from "@/lib/filters";
import { parseBookLanguage, parseBookSort } from "@/lib/book-sort";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      speciesId?: string;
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
    const speciesId = body.speciesId?.trim();
    if (!speciesId) {
      return NextResponse.json({ error: "speciesId fehlt" }, { status: 400 });
    }
    const result = await getBookLeafMetaForSearch(speciesId, {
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
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
