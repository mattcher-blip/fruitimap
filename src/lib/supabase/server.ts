import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveSupabaseServerEnv,
  type ResolvedSupabaseServerEnv,
} from "./env";

let cached: SupabaseClient | null = null;
let cachedKeyFingerprint: string | null = null;

/**
 * Server-Client für API-Routes / RSC.
 *
 * Liest (in dieser Reihenfolge):
 *   URL:  SUPABASE_URL → NEXT_PUBLIC_SUPABASE_URL
 *   Key:  SUPABASE_SERVICE_ROLE_KEY → SUPABASE_SECRET_KEY
 *         → NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY → NEXT_PUBLIC_SUPABASE_ANON_KEY
 *
 * Unterstützt Legacy-JWTs (eyJ…) und neue Keys (sb_secret_… / sb_publishable_…).
 * Bei sb_secret_ wird der Key primär über den `apikey`-Header gesendet
 * (kein JWT — Bearer-JWT-Parsing vermeiden).
 */
export function getSupabaseServerClient(): SupabaseClient {
  const resolved = resolveSupabaseServerEnv();
  if (!resolved.ok) {
    throw new Error(resolved.error);
  }

  const fingerprint = `${resolved.urlSource}:${resolved.keySource}:${resolved.keyKind}:${resolved.url}`;
  if (cached && cachedKeyFingerprint === fingerprint) {
    return cached;
  }

  const options: Parameters<typeof createClient>[2] = {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  };

  // Neue Secret-Keys (sb_secret_…) sind keine JWTs. createClient setzt
  // standardmäßig Authorization: Bearer <key> — die Plattform antwortet dann
  // oft mit "Invalid JWT". Secret nur über `apikey` senden.
  if (resolved.keyKind === "sb_secret") {
    const secret = resolved.key;
    options.global = {
      headers: {
        apikey: secret,
      },
      fetch: (input, init = {}) => {
        const headers = new Headers(init.headers);
        headers.set("apikey", secret);
        headers.delete("Authorization");
        return fetch(input, { ...init, headers });
      },
    };
  }

  cached = createClient(resolved.url, resolved.key, options);
  cachedKeyFingerprint = fingerprint;
  return cached;
}

/** Wie getSupabaseServerClient, aber null statt Throw (nur für optionale Pfade). */
export function tryGetSupabaseServerClient(): SupabaseClient | null {
  try {
    return getSupabaseServerClient();
  } catch {
    return null;
  }
}

export function getServerEnvResolution(): ResolvedSupabaseServerEnv {
  return resolveSupabaseServerEnv();
}
