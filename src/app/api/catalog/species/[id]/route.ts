import { NextResponse } from "next/server";
import { parseBookLanguage } from "@/lib/book-sort";
import { querySpeciesSteckbrief } from "@/lib/catalog/locale-query";
import { getBookLeafMeta } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const url = new URL(request.url);
  const locale = parseBookLanguage(
    url.searchParams.get("locale") ?? url.searchParams.get("lang"),
  );
  const includeMeta = url.searchParams.get("meta") !== "0";
  try {
    const result = await querySpeciesSteckbrief(id, locale);
    if (!result.data) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    if (!includeMeta) {
      return NextResponse.json(result);
    }
    const meta = await getBookLeafMeta(id, result.data.profile.used_parts, undefined, {
      scope: "fruits",
      search: { query: "", filters: {}, hideExcluded: true },
      language: locale,
      locale,
    });
    return NextResponse.json({ ...result, meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
