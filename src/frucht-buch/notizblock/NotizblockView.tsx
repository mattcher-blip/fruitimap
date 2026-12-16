"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ProHint } from "@/components/ProHint";
import { SpeciesQuickLinks } from "@/frucht-buch/SpeciesQuickLinks";
import {
  NOTE_CATEGORY_LABELS,
  createNote,
  deleteNote,
  filterNotes,
  listNotes,
  updateNote,
  type NoteCategory,
  type NoteInput,
  type UserNote,
} from "@/lib/notes";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { listSteckbriefe } from "@/lib/species";
import styles from "./notizblock.module.css";

const EMPTY: NoteInput = {
  species_id: null,
  category: "observation",
  title: "",
  body: "",
};

export function NotizblockView() {
  const species = useMemo(() => listSteckbriefe(), []);
  const speciesById = useMemo(
    () => new Map(species.map((s) => [s.species.id, s])),
    [species],
  );

  const [notes, setNotes] = useState<UserNote[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<NoteInput>(EMPTY);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<NoteCategory | "all">("all");
  const [speciesFilter, setSpeciesFilter] = useState<string | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const data = await listNotes();
    setNotes(data);
  }, []);

  useEffect(() => {
    void reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
    });
  }, [reload]);

  const visible = useMemo(
    () =>
      filterNotes(notes, {
        query,
        category,
        species_id: speciesFilter,
      }),
    [notes, query, category, speciesFilter],
  );

  function startCreate() {
    setEditingId(null);
    setForm({
      ...EMPTY,
      species_id: species[0]?.species.id ?? null,
    });
    setError(null);
  }

  function startEdit(note: UserNote) {
    setEditingId(note.id);
    setForm({
      species_id: note.species_id,
      category: note.category,
      title: note.title,
      body: note.body,
    });
    setError(null);
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.title.trim() && !form.body.trim()) {
      setError("Titel oder Text eingeben.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingId) await updateNote(editingId, form);
      else await createNote(form);
      await reload();
      startCreate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Notiz wirklich löschen?")) return;
    setBusy(true);
    setError(null);
    try {
      await deleteNote(id);
      if (editingId === id) startCreate();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const selectedSpecies = form.species_id ? speciesById.get(form.species_id) : undefined;

  return (
    <div className={styles.layout}>
      <section className={styles.panel}>
        <div className={styles.itemHead}>
          <h2 className={styles.panelTitle}>
            {editingId ? "Notiz bearbeiten" : "Neue Notiz"}
          </h2>
          {editingId && (
            <button type="button" className={styles.secondary} onClick={startCreate}>
              Neu
            </button>
          )}
        </div>

        <p className={styles.status}>
          {isSupabaseConfigured()
            ? "Supabase bereit — mit Login greifen RLS-Policies auf user_notes."
            : "Lokaler Modus (localStorage). Später Sync über user_notes + RLS."}
        </p>

        <form className={styles.form} onSubmit={onSubmit}>
          <label className={styles.label}>
            Art
            <select
              className={styles.select}
              value={form.species_id ?? ""}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  species_id: e.target.value || null,
                }))
              }
            >
              <option value="">Ohne Artbezug</option>
              {species.map((s) => (
                <option key={s.species.id} value={s.species.id}>
                  {s.species.scientific_name}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.label}>
            Kategorie
            <select
              className={styles.select}
              value={form.category}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  category: e.target.value as NoteCategory,
                }))
              }
            >
              {(Object.keys(NOTE_CATEGORY_LABELS) as NoteCategory[]).map((key) => (
                <option key={key} value={key}>
                  {NOTE_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>
          </label>

          <label className={styles.label}>
            Titel
            <input
              className={styles.input}
              value={form.title}
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
              placeholder="z. B. Verkostung September"
            />
          </label>

          <label className={styles.label}>
            Notiz
            <textarea
              className={styles.textarea}
              value={form.body}
              onChange={(e) => setForm((f) => ({ ...f, body: e.target.value }))}
              placeholder="Geschmack, Aussaat, Beobachtung …"
            />
          </label>

          {selectedSpecies && (
            <SpeciesQuickLinks
              speciesId={selectedSpecies.species.id}
              genusName={selectedSpecies.genus.scientific_name}
              compact
            />
          )}

          {error && <p className={styles.error}>{error}</p>}

          <div className={styles.actions}>
            <button className={styles.primary} type="submit" disabled={busy}>
              {editingId ? "Aktualisieren" : "Anlegen"}
            </button>
            {editingId && (
              <button
                type="button"
                className={styles.danger}
                disabled={busy}
                onClick={() => void onDelete(editingId)}
              >
                Löschen
              </button>
            )}
          </div>
        </form>

        <ProHint feature="Sync über Geräte und Spot-Verknüpfung" compact />
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Einträge ({visible.length})</h2>

        <div className={styles.filters}>
          <label className={styles.label}>
            Suche
            <input
              className={styles.input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Text filtern …"
            />
          </label>
          <label className={styles.label}>
            Kategorie
            <select
              className={styles.select}
              value={category}
              onChange={(e) => setCategory(e.target.value as NoteCategory | "all")}
            >
              <option value="all">Alle</option>
              {(Object.keys(NOTE_CATEGORY_LABELS) as NoteCategory[]).map((key) => (
                <option key={key} value={key}>
                  {NOTE_CATEGORY_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.label}>
            Art
            <select
              className={styles.select}
              value={speciesFilter}
              onChange={(e) =>
                setSpeciesFilter(e.target.value === "all" ? "all" : e.target.value)
              }
            >
              <option value="all">Alle</option>
              {species.map((s) => (
                <option key={s.species.id} value={s.species.id}>
                  {s.species.scientific_name}
                </option>
              ))}
            </select>
          </label>
        </div>

        {visible.length === 0 ? (
          <p className={styles.empty}>Keine Notizen für diese Filter.</p>
        ) : (
          <ul className={styles.list}>
            {visible.map((note) => {
              const linked = note.species_id
                ? speciesById.get(note.species_id)
                : undefined;
              return (
                <li
                  key={note.id}
                  className={
                    editingId === note.id
                      ? `${styles.item} ${styles.itemActive}`
                      : styles.item
                  }
                >
                  <div className={styles.itemHead}>
                    <h3 className={styles.itemTitle}>
                      {note.title || "Ohne Titel"}
                    </h3>
                    <span className={styles.badge}>
                      {NOTE_CATEGORY_LABELS[note.category]}
                    </span>
                  </div>
                  <p className={styles.meta}>
                    {linked?.species.scientific_name ?? "Ohne Art"} ·{" "}
                    {new Date(note.updated_at).toLocaleString("de-DE")}
                  </p>
                  {note.body && <p className={styles.body}>{note.body}</p>}
                  <div className={styles.itemActions}>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={() => startEdit(note)}
                    >
                      Bearbeiten
                    </button>
                    <button
                      type="button"
                      className={styles.danger}
                      onClick={() => void onDelete(note.id)}
                    >
                      Löschen
                    </button>
                    <SpeciesQuickLinks
                      speciesId={note.species_id}
                      genusName={linked?.genus.scientific_name}
                      compact
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
