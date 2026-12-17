import { NextResponse } from "next/server";
import { getScopeCounts } from "@/lib/catalog/queries";
import { getSupabaseEnvDiagnostics } from "@/lib/supabase/env";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const counts = await getScopeCounts();
    // Temporär: bei Fehler 200 + error-Feld, damit Vercel/Browser den Text ohne 500 sehen
    if (counts.source === "error") {
      console.error("[api/catalog/counts]", counts.error, counts.env);
      return NextResponse.json(counts, { status: 200 });
    }
    return NextResponse.json(counts);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unbekannter Fehler";
    console.error("[api/catalog/counts] Uncaught:", message, getSupabaseEnvDiagnostics());
    return NextResponse.json(
      {
        fruits: 0,
        all: 0,
        source: "error",
        error: message,
        env: getSupabaseEnvDiagnostics(),
      },
      { status: 200 },
    );
  }
}
