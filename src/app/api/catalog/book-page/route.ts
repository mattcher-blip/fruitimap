import { NextResponse } from "next/server";
import { getBookPageByNumber } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const page = Number(url.searchParams.get("page") ?? "1");
  const fruitLeaf = url.searchParams.get("scope") !== "all";
  try {
    const result = await getBookPageByNumber(
      Number.isFinite(page) ? page : 1,
      fruitLeaf,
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
