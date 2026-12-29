"use client";

import { useEffect, useState } from "react";
import { bookCopy } from "@/lib/book-copy";
import { createNote, listNotes, type UserNote } from "@/lib/notes";
import styles from "./ArtSteckbrief.module.css";

type SpeciesNotesProps = {
  speciesId: string;
  scientificName: string;
  language?: string;
  embedded?: boolean;
};

export function SpeciesNotes({
  speciesId,
  scientificName,
  language = "de",
  embedded = false,
}: SpeciesNotesProps) {
  const copy = bookCopy(language);
  const [notes, setNotes] = useState<UserNote[]>([]);
  const [draft, setDraft] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listNotes()
      .then((rows) => setNotes(rows.filter((n) => n.species_id === speciesId)))
      .catch(() => setNotes([]));
  }, [speciesId]);

  async function saveNote() {
    const body = draft.trim();
    if (!body) return;
    setSaving(true);
    setError(null);
    try {
      const created = await createNote({
        species_id: speciesId,
        category: "observation",
        title: scientificName,
        body,
      });
      setNotes((prev) => [created, ...prev]);
      setDraft("");
    } catch (err) {
      setError(err instanceof Error ? err.message : copy.noteSaveError);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={embedded ? styles.notesEmbedded : styles.notesBlock} aria-label={copy.notes}>
      {embedded ? null : <h2 className={styles.proseTitle}>{copy.notes}</h2>}
      {notes.length > 0 && (
        <ul className={styles.noteList}>
          {notes.map((note) => (
            <li key={note.id} className={styles.noteItem}>
              {note.body}
            </li>
          ))}
        </ul>
      )}
      <label className={styles.noteField}>
        <span className={styles.srOnly}>
          {copy.noteFor} {scientificName}
        </span>
        <textarea
          className={styles.noteArea}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={copy.notePlaceholder}
          rows={5}
        />
      </label>
      <button
        type="button"
        className={styles.noteSave}
        disabled={saving || !draft.trim()}
        onClick={() => void saveNote()}
      >
        {saving ? copy.savingNote : copy.saveNote}
      </button>
      {error && <p className={styles.noteError}>{error}</p>}
    </section>
  );
}
