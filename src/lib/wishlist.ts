/**
 * Wunschliste — Typen + Repository.
 * Tabelle: public.wishlist_items (+ wish_type, status in Migration 002).
 * RLS: nur eigene Zeilen (siehe 001).
 */

import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { listSteckbriefe } from "@/lib/species";

export type WishlistWishType = "fruit" | "seed" | "sapling";
export type WishlistStatus = "wanted" | "found" | "done";

export type WishlistItem = {
  id: string;
  user_id: string;
  species_id: string;
  notes: string | null;
  priority: number;
  wish_type: WishlistWishType;
  status: WishlistStatus;
  created_at: string;
  updated_at: string;
};

export type WishlistInput = {
  species_id: string;
  notes: string;
  priority: number;
  wish_type: WishlistWishType;
  status: WishlistStatus;
};

export const WISH_TYPE_LABELS: Record<WishlistWishType, string> = {
  fruit: "Frucht",
  seed: "Samen",
  sapling: "Jungpflanze",
};

export const WISH_STATUS_LABELS: Record<WishlistStatus, string> = {
  wanted: "Gesucht",
  found: "Gefunden",
  done: "Erledigt",
};

const STORAGE_KEY = "fruitimap.wishlist_items.v1";
const LOCAL_USER = "local-user";

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `wish-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readLocal(): WishlistItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedLocal();
    return JSON.parse(raw) as WishlistItem[];
  } catch {
    return seedLocal();
  }
}

function writeLocal(items: WishlistItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
}

function seedLocal(): WishlistItem[] {
  const demo = listSteckbriefe()[1] ?? listSteckbriefe()[0];
  const seed: WishlistItem[] = demo
    ? [
        {
          id: newId(),
          user_id: LOCAL_USER,
          species_id: demo.species.id,
          notes: "Samen für Frühjahrsaussaat",
          priority: 2,
          wish_type: "seed",
          status: "wanted",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
      ]
    : [];
  writeLocal(seed);
  return seed;
}

export type WishlistFilter = {
  query?: string;
  wish_type?: WishlistWishType | "all";
  status?: WishlistStatus | "all";
};

export type WishlistSort = "priority" | "status" | "alpha" | "date";

export const WISH_SORT_LABELS: Record<WishlistSort, string> = {
  priority: "Priorität",
  status: "Status",
  alpha: "Alphabet",
  date: "Datum",
};

const STATUS_ORDER: Record<WishlistStatus, number> = {
  wanted: 0,
  found: 1,
  done: 2,
};

export function filterWishlist(
  items: WishlistItem[],
  filter: WishlistFilter,
): WishlistItem[] {
  const q = filter.query?.trim().toLowerCase() ?? "";
  return items
    .filter((item) => {
      if (filter.wish_type && filter.wish_type !== "all" && item.wish_type !== filter.wish_type) {
        return false;
      }
      if (filter.status && filter.status !== "all" && item.status !== filter.status) {
        return false;
      }
      if (!q) return true;
      return (item.notes ?? "").toLowerCase().includes(q);
    })
    .sort((a, b) => compareWishlistItems(a, b, "priority"));
}

export function compareWishlistItems(
  a: WishlistItem,
  b: WishlistItem,
  sort: WishlistSort,
  names?: { a: string; b: string },
): number {
  if (sort === "priority") {
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.updated_at.localeCompare(a.updated_at);
  }
  if (sort === "status") {
    const byStatus = STATUS_ORDER[a.status] - STATUS_ORDER[b.status];
    if (byStatus !== 0) return byStatus;
    if (b.priority !== a.priority) return b.priority - a.priority;
    return b.updated_at.localeCompare(a.updated_at);
  }
  if (sort === "alpha") {
    const left = (names?.a ?? a.species_id).toLocaleLowerCase("de");
    const right = (names?.b ?? b.species_id).toLocaleLowerCase("de");
    const byName = left.localeCompare(right, "de");
    if (byName !== 0) return byName;
    return b.priority - a.priority;
  }
  return b.created_at.localeCompare(a.created_at);
}

export function sortWishlist(
  items: WishlistItem[],
  sort: WishlistSort,
  nameOf?: (item: WishlistItem) => string,
): WishlistItem[] {
  return [...items].sort((a, b) =>
    compareWishlistItems(a, b, sort, {
      a: nameOf?.(a) ?? a.species_id,
      b: nameOf?.(b) ?? b.species_id,
    }),
  );
}

export async function listWishlist(): Promise<WishlistItem[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("wishlist_items")
        .select("*")
        .order("priority", { ascending: false })
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as WishlistItem[];
    }
  }
  return readLocal();
}

export async function createWishlistItem(input: WishlistInput): Promise<WishlistItem> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("wishlist_items")
        .insert({
          user_id: sessionData.session.user.id,
          species_id: input.species_id,
          notes: input.notes.trim() || null,
          priority: input.priority,
          wish_type: input.wish_type,
          status: input.status,
        })
        .select("*")
        .single();
      if (error) throw error;
      return data as WishlistItem;
    }
  }

  const all = readLocal();
  const duplicate = all.find(
    (i) => i.species_id === input.species_id && i.wish_type === input.wish_type,
  );
  if (duplicate) {
    throw new Error("Dieser Wunschtyp existiert bereits für die Art.");
  }

  const item: WishlistItem = {
    id: newId(),
    user_id: LOCAL_USER,
    species_id: input.species_id,
    notes: input.notes.trim() || null,
    priority: input.priority,
    wish_type: input.wish_type,
    status: input.status,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  writeLocal([item, ...all]);
  return item;
}

export async function updateWishlistItem(
  id: string,
  input: WishlistInput,
): Promise<WishlistItem> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("wishlist_items")
        .update({
          species_id: input.species_id,
          notes: input.notes.trim() || null,
          priority: input.priority,
          wish_type: input.wish_type,
          status: input.status,
        })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return data as WishlistItem;
    }
  }

  const all = readLocal();
  const idx = all.findIndex((i) => i.id === id);
  if (idx < 0) throw new Error("Wunsch nicht gefunden");
  const clash = all.find(
    (i) =>
      i.id !== id &&
      i.species_id === input.species_id &&
      i.wish_type === input.wish_type,
  );
  if (clash) throw new Error("Dieser Wunschtyp existiert bereits für die Art.");

  const updated: WishlistItem = {
    ...all[idx],
    species_id: input.species_id,
    notes: input.notes.trim() || null,
    priority: input.priority,
    wish_type: input.wish_type,
    status: input.status,
    updated_at: nowIso(),
  };
  all[idx] = updated;
  writeLocal(all);
  return updated;
}

export async function listWishlistForSpecies(
  speciesId: string,
): Promise<WishlistItem[]> {
  const items = await listWishlist();
  return items.filter((item) => item.species_id === speciesId);
}

export async function toggleSpeciesWishlist(speciesId: string): Promise<boolean> {
  const items = await listWishlist();
  const existing = items.filter((item) => item.species_id === speciesId);
  if (existing.length > 0) {
    for (const item of existing) {
      await deleteWishlistItem(item.id);
    }
    return false;
  }
  await createWishlistItem({
    species_id: speciesId,
    notes: "",
    priority: 2,
    wish_type: "fruit",
    status: "wanted",
  });
  return true;
}

export async function deleteWishlistItem(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { error } = await supabase.from("wishlist_items").delete().eq("id", id);
      if (error) throw error;
      return;
    }
  }
  writeLocal(readLocal().filter((i) => i.id !== id));
}
