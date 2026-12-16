import { NextResponse } from "next/server";
import { identifyCatalogMatches } from "@/lib/catalog/queries";
import { parseFoodScope } from "@/lib/catalog/scope";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  const scope = parseFoodScope(url.searchParams.get("scope"));
  try {
    const matches = await identifyCatalogMatches(q, scope);
    return NextResponse.json({
      source: "query",
      label: q,
      matches,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
