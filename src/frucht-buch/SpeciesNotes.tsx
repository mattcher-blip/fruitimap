"use client";

import { useEffect, useState } from "react";
import { createNote, listNotes, type UserNote } from "@/lib/notes";
import styles from "./ArtSteckbrief.module.css";

type SpeciesNotesProps = {
  speciesId: string;
  scientificName: string;
};

export function SpeciesNotes({ speciesId, scientificName }: SpeciesNotesProps) {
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
      setError(err instanceof Error ? err.message : "Notiz konnte nicht gespeichert werden");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.notesBlock} aria-label="Notizen">
      <h2 className={styles.proseTitle}>Notizen</h2>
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
        <span className={styles.srOnly}>Notiz zu {scientificName}</span>
        <textarea
          className={styles.noteArea}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Eigene Beobachtung, Geschmack, Fundort …"
          rows={5}
        />
      </label>
      <button
        type="button"
        className={styles.noteSave}
        disabled={saving || !draft.trim()}
        onClick={() => void saveNote()}
      >
        {saving ? "Speichert …" : "Notiz eintragen"}
      </button>
      {error && <p className={styles.noteError}>{error}</p>}
    </section>
  );
}
