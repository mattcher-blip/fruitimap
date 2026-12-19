import { NextResponse } from "next/server";
import { getBookLeafMeta, getSteckbriefLive } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
  const { id } = await context.params;
  try {
    const result = await getSteckbriefLive(id);
    if (!result.data) {
      return NextResponse.json({ error: "Nicht gefunden" }, { status: 404 });
    }
    const meta = await getBookLeafMeta(id, result.data.profile.used_parts);
    return NextResponse.json({ ...result, meta });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
