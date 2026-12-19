import { NextResponse } from "next/server";
import { listBookStreamIds } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";
import type { FilterKey, FilterValue } from "@/lib/filters";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      scope?: string;
      query?: string;
      filters?: Record<FilterKey, FilterValue>;
      photoOnly?: boolean;
      speciesIds?: string[];
      traitMode?: "resilient" | "strict";
    };
    const result = await listBookStreamIds({
      scope: parseFoodScope(body.scope ?? null),
      search: {
        query: body.query ?? "",
        filters: body.filters ?? {},
        photoOnly: Boolean(body.photoOnly),
        speciesIds: Array.isArray(body.speciesIds) ? body.speciesIds : undefined,
        traitMode: body.traitMode === "strict" ? "strict" : "resilient",
      },
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
