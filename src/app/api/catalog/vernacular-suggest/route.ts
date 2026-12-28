import { NextResponse } from "next/server";
import { parseBookLanguage } from "@/lib/book-sort";
import { suggestVernacularNames } from "@/lib/catalog/vernacular-suggest";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";
  const limit = Number(url.searchParams.get("limit") ?? "12");
  const locale = parseBookLanguage(
    url.searchParams.get("locale") ?? url.searchParams.get("lang"),
  );
  const allLanguages = url.searchParams.get("allLang") === "1";

  const started = Date.now();
  try {
    const result = await suggestVernacularNames({
      query,
      limit: Number.isFinite(limit) ? limit : 12,
      locale,
      languageCodes: allLanguages ? null : undefined,
    });
    console.info(
      `[vernacular-suggest] q=${JSON.stringify(query)} locale=${locale} hits=${result.items.length} ${Date.now() - started}ms`,
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.info(
      `[vernacular-suggest] q=${JSON.stringify(query)} error ${Date.now() - started}ms`,
    );
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
