import { NextResponse } from "next/server";
import { setSpeciesExcluded } from "@/lib/catalog/queries";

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
    const body = (await request.json().catch(() => null)) as { excluded?: boolean } | null;
    if (typeof body?.excluded !== "boolean") {
      return NextResponse.json({ error: "excluded fehlt" }, { status: 400 });
    }
    await setSpeciesExcluded(speciesId, body.excluded);
    return NextResponse.json({ speciesId, excluded: body.excluded });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Ausblenden fehlgeschlagen";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
