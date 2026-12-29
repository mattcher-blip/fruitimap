import { NextResponse } from "next/server";
import { setSpeciesNeedsMediaRefresh } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ id: string }>;
};

export async function POST(request: Request, context: RouteContext) {
  const { id } = await context.params;
  const speciesId = id?.trim();
  if (!speciesId) {
    return NextResponse.json({ error: "speciesId fehlt" }, { status: 400 });
  }
  try {
    const body = (await request.json().catch(() => null)) as {
      needsMediaRefresh?: boolean;
    } | null;
    if (typeof body?.needsMediaRefresh !== "boolean") {
      return NextResponse.json({ error: "needsMediaRefresh fehlt" }, { status: 400 });
    }
    await setSpeciesNeedsMediaRefresh(speciesId, body.needsMediaRefresh);
    return NextResponse.json({
      speciesId,
      needsMediaRefresh: body.needsMediaRefresh,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Bild-Nacharbeit fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
