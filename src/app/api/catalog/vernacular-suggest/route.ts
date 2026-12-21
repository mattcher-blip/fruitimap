import { NextResponse } from "next/server";
import { parseBookLanguage } from "@/lib/book-sort";
import { suggestVernacularNames } from "@/lib/catalog/vernacular-suggest";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const query = url.searchParams.get("q") ?? "";
  const limit = Number(url.searchParams.get("limit") ?? "25");
  const locale = parseBookLanguage(
    url.searchParams.get("locale") ?? url.searchParams.get("lang"),
  );
  const allLanguages = url.searchParams.get("allLang") === "1";

  try {
    const result = await suggestVernacularNames({
      query,
      limit: Number.isFinite(limit) ? limit : 25,
      locale,
      languageCodes: allLanguages ? null : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
