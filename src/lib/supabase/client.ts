import { createClient, type SupabaseClient } from "@supabase/supabase-js";

let browserClient: SupabaseClient | null = null;

function browserUrl(): string | null {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url || url.includes("your-project")) return null;
  return url;
}

function browserKey(): string | null {
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() ||
    null;
  if (!key || key.includes("your-")) return null;
  return key;
}

/** Browser: braucht NEXT_PUBLIC_SUPABASE_URL + Anon/Publishable-Key. */
export function isSupabaseConfigured(): boolean {
  return Boolean(browserUrl() && browserKey());
}

/** Browser-Client (anon / publishable). RLS greift nach Login über auth.uid(). */
export function getSupabaseBrowserClient(): SupabaseClient | null {
  const url = browserUrl();
  const key = browserKey();
  if (!url || !key) return null;
  if (browserClient) return browserClient;

  browserClient = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
    },
  });
  return browserClient;
}
