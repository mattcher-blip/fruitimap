/**
 * Notizblock — Typen + Repository.
 * Tabelle: public.user_notes (Migration 002), RLS: nur eigene Zeilen.
 * Ohne Auth/Supabase: lokale Persistenz (localStorage).
 */

import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import { listSteckbriefe } from "@/lib/species";

export type NoteCategory = "tasting" | "cultivation" | "observation" | "other";

export type UserNote = {
  id: string;
  user_id: string;
  species_id: string | null;
  category: NoteCategory;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
};

export type NoteInput = {
  species_id: string | null;
  category: NoteCategory;
  title: string;
  body: string;
};

export const NOTE_CATEGORY_LABELS: Record<NoteCategory, string> = {
  tasting: "Geschmack / Verkostung",
  cultivation: "Kultivierung / Aussaat",
  observation: "Beobachtung",
  other: "Sonstiges",
};

const STORAGE_KEY = "fruitimap.user_notes.v1";
const LOCAL_USER = "local-user";

function nowIso(): string {
  return new Date().toISOString();
}

function newId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `note-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

function readLocal(): UserNote[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seedLocal();
    return JSON.parse(raw) as UserNote[];
  } catch {
    return seedLocal();
  }
}

function writeLocal(notes: UserNote[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(notes));
}

function seedLocal(): UserNote[] {
  const demo = listSteckbriefe()[0];
  const seed: UserNote[] = demo
    ? [
        {
          id: newId(),
          user_id: LOCAL_USER,
          species_id: demo.species.id,
          category: "tasting",
          title: "Erste Verkostung",
          body: "Süß-säuerlich, knackig — gut für Most.",
          created_at: nowIso(),
          updated_at: nowIso(),
        },
      ]
    : [];
  writeLocal(seed);
  return seed;
}

export type NoteFilter = {
  query?: string;
  category?: NoteCategory | "all";
  species_id?: string | "all";
};

export function filterNotes(notes: UserNote[], filter: NoteFilter): UserNote[] {
  const q = filter.query?.trim().toLowerCase() ?? "";
  return notes
    .filter((n) => {
      if (filter.category && filter.category !== "all" && n.category !== filter.category) {
        return false;
      }
      if (filter.species_id && filter.species_id !== "all" && n.species_id !== filter.species_id) {
        return false;
      }
      if (!q) return true;
      const hay = `${n.title} ${n.body} ${n.category}`.toLowerCase();
      return hay.includes(q);
    })
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

export async function listNotes(): Promise<UserNote[]> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("user_notes")
        .select("*")
        .order("updated_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as UserNote[];
    }
  }
  return readLocal();
}

export async function createNote(input: NoteInput): Promise<UserNote> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("user_notes")
        .insert({
          user_id: sessionData.session.user.id,
          species_id: input.species_id,
          category: input.category,
          title: input.title.trim(),
          body: input.body.trim(),
        })
        .select("*")
        .single();
      if (error) throw error;
      return data as UserNote;
    }
  }

  const note: UserNote = {
    id: newId(),
    user_id: LOCAL_USER,
    species_id: input.species_id,
    category: input.category,
    title: input.title.trim(),
    body: input.body.trim(),
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  const all = readLocal();
  writeLocal([note, ...all]);
  return note;
}

export async function updateNote(id: string, input: NoteInput): Promise<UserNote> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { data, error } = await supabase
        .from("user_notes")
        .update({
          species_id: input.species_id,
          category: input.category,
          title: input.title.trim(),
          body: input.body.trim(),
        })
        .eq("id", id)
        .select("*")
        .single();
      if (error) throw error;
      return data as UserNote;
    }
  }

  const all = readLocal();
  const idx = all.findIndex((n) => n.id === id);
  if (idx < 0) throw new Error("Notiz nicht gefunden");
  const updated: UserNote = {
    ...all[idx],
    species_id: input.species_id,
    category: input.category,
    title: input.title.trim(),
    body: input.body.trim(),
    updated_at: nowIso(),
  };
  all[idx] = updated;
  writeLocal(all);
  return updated;
}

export async function deleteNote(id: string): Promise<void> {
  const supabase = getSupabaseBrowserClient();
  if (supabase && isSupabaseConfigured()) {
    const { data: sessionData } = await supabase.auth.getSession();
    if (sessionData.session) {
      const { error } = await supabase.from("user_notes").delete().eq("id", id);
      if (error) throw error;
      return;
    }
  }

  writeLocal(readLocal().filter((n) => n.id !== id));
}
