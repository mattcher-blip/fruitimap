/**
 * Zentrale Env-Auflösung für Supabase.
 *
 * Server (API / RSC) liest bevorzugt:
 *   SUPABASE_URL
 *   SUPABASE_SERVICE_ROLE_KEY  |  SUPABASE_SECRET_KEY
 * und fällt zurück auf NEXT_PUBLIC_* (URL / anon|publishable).
 *
 * Browser braucht weiterhin NEXT_PUBLIC_SUPABASE_URL +
 * NEXT_PUBLIC_SUPABASE_ANON_KEY (oder NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY).
 */

export type SupabaseKeyKind =
  | "sb_secret"
  | "sb_publishable"
  | "service_role_jwt"
  | "anon_jwt"
  | "unknown";

export type SupabaseEnvDiagnostics = {
  hasSupabaseUrl: boolean;
  hasNextPublicUrl: boolean;
  hasServiceRoleKey: boolean;
  hasSecretKey: boolean;
  hasAnonKey: boolean;
  hasPublishableKey: boolean;
  resolvedUrlSource: string | null;
  resolvedKeySource: string | null;
  resolvedKeyKind: SupabaseKeyKind | null;
};

function present(value: string | undefined | null): boolean {
  return Boolean(value && value.trim() && !value.includes("your-project") && !value.includes("your-"));
}

export function detectKeyKind(key: string): SupabaseKeyKind {
  if (key.startsWith("sb_secret_")) return "sb_secret";
  if (key.startsWith("sb_publishable_")) return "sb_publishable";
  if (key.startsWith("eyJ")) {
    // Legacy JWTs — service_role vs anon nicht sicher aus dem Prefix; Heuristik über Länge unnötig
    return key.length > 200 ? "service_role_jwt" : "anon_jwt";
  }
  return "unknown";
}

export function getSupabaseEnvDiagnostics(): SupabaseEnvDiagnostics {
  const supabaseUrl = process.env.SUPABASE_URL;
  const nextPublicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRole = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const secretKey = process.env.SUPABASE_SECRET_KEY;
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const publishable = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

  let resolvedUrlSource: string | null = null;
  if (present(supabaseUrl)) resolvedUrlSource = "SUPABASE_URL";
  else if (present(nextPublicUrl)) resolvedUrlSource = "NEXT_PUBLIC_SUPABASE_URL";

  let resolvedKeySource: string | null = null;
  let resolvedKeyKind: SupabaseKeyKind | null = null;
  if (present(serviceRole)) {
    resolvedKeySource = "SUPABASE_SERVICE_ROLE_KEY";
    resolvedKeyKind = detectKeyKind(serviceRole!);
  } else if (present(secretKey)) {
    resolvedKeySource = "SUPABASE_SECRET_KEY";
    resolvedKeyKind = detectKeyKind(secretKey!);
  } else if (present(publishable)) {
    resolvedKeySource = "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY";
    resolvedKeyKind = detectKeyKind(publishable!);
  } else if (present(anonKey)) {
    resolvedKeySource = "NEXT_PUBLIC_SUPABASE_ANON_KEY";
    resolvedKeyKind = detectKeyKind(anonKey!);
  }

  return {
    hasSupabaseUrl: present(supabaseUrl),
    hasNextPublicUrl: present(nextPublicUrl),
    hasServiceRoleKey: present(serviceRole),
    hasSecretKey: present(secretKey),
    hasAnonKey: present(anonKey),
    hasPublishableKey: present(publishable),
    resolvedUrlSource,
    resolvedKeySource,
    resolvedKeyKind,
  };
}

export type ResolvedSupabaseServerEnv =
  | {
      ok: true;
      url: string;
      key: string;
      keyKind: SupabaseKeyKind;
      urlSource: string;
      keySource: string;
    }
  | {
      ok: false;
      error: string;
      diagnostics: SupabaseEnvDiagnostics;
    };

/** Server-Credentials: URL + Secret/Service-Role (Fallback: Publishable/Anon). */
export function resolveSupabaseServerEnv(): ResolvedSupabaseServerEnv {
  const diagnostics = getSupabaseEnvDiagnostics();

  const url =
    (present(process.env.SUPABASE_URL) && process.env.SUPABASE_URL!.trim()) ||
    (present(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
      process.env.NEXT_PUBLIC_SUPABASE_URL!.trim()) ||
    null;

  const key =
    (present(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
      process.env.SUPABASE_SERVICE_ROLE_KEY!.trim()) ||
    (present(process.env.SUPABASE_SECRET_KEY) &&
      process.env.SUPABASE_SECRET_KEY!.trim()) ||
    (present(process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) &&
      process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!.trim()) ||
    (present(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY) &&
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!.trim()) ||
    null;

  if (!url || !key) {
    const missing: string[] = [];
    if (!url) {
      missing.push("SUPABASE_URL oder NEXT_PUBLIC_SUPABASE_URL");
    }
    if (!key) {
      missing.push(
        "SUPABASE_SERVICE_ROLE_KEY oder SUPABASE_SECRET_KEY (oder NEXT_PUBLIC_SUPABASE_ANON_KEY / PUBLISHABLE_KEY)",
      );
    }
    return {
      ok: false,
      error: `Supabase-Env unvollständig. Fehlt: ${missing.join("; ")}. Gesehen: ${JSON.stringify(diagnostics)}`,
      diagnostics,
    };
  }

  return {
    ok: true,
    url,
    key,
    keyKind: detectKeyKind(key),
    urlSource: diagnostics.resolvedUrlSource!,
    keySource: diagnostics.resolvedKeySource!,
  };
}
