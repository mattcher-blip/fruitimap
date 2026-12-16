import { NextResponse } from "next/server";
import { getScopeCounts } from "@/lib/catalog/queries";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const counts = await getScopeCounts();
    return NextResponse.json(counts);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
