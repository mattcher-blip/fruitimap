"use client";

import { useCallback, useEffect, useState } from "react";
import {
  WISH_STATUS_LABELS,
  WISH_TYPE_LABELS,
  createWishlistItem,
  deleteWishlistItem,
  listWishlistForSpecies,
  updateWishlistItem,
  type WishlistInput,
  type WishlistItem,
  type WishlistStatus,
  type WishlistWishType,
} from "@/lib/wishlist";
import styles from "./WishlistEditor.module.css";

type WishlistEditorProps = {
  speciesId: string;
  focusWishId?: string | null;
  onChanged?: () => void;
};

function emptyForm(speciesId: string): WishlistInput {
  return {
    species_id: speciesId,
    notes: "",
    priority: 2,
    wish_type: "fruit",
    status: "wanted",
  };
}

export function WishlistEditor({
  speciesId,
  focusWishId,
  onChanged,
}: WishlistEditorProps) {
  const [items, setItems] = useState<WishlistItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(focusWishId ?? null);
  const [form, setForm] = useState<WishlistInput>(emptyForm(speciesId));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    const rows = await listWishlistForSpecies(speciesId);
    setItems(rows);
    return rows;
  }, [speciesId]);

  useEffect(() => {
    let cancelled = false;
    void reload()
      .then((rows) => {
        if (cancelled) return;
        const focused = focusWishId
          ? rows.find((row) => row.id === focusWishId)
          : rows[0];
        if (focused) {
          setEditingId(focused.id);
          setForm({
            species_id: focused.species_id,
            notes: focused.notes ?? "",
            priority: focused.priority,
            wish_type: focused.wish_type,
            status: focused.status,
          });
        } else {
          setEditingId(null);
          setForm(emptyForm(speciesId));
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Wunsch laden fehlgeschlagen");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [focusWishId, reload, speciesId]);

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm(speciesId));
    setError(null);
  }

  function startEdit(item: WishlistItem) {
    setEditingId(item.id);
    setForm({
      species_id: item.species_id,
      notes: item.notes ?? "",
      priority: item.priority,
      wish_type: item.wish_type,
      status: item.status,
    });
    setError(null);
  }

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (editingId) await updateWishlistItem(editingId, form);
      else await createWishlistItem(form);
      const rows = await reload();
      const next = editingId
        ? rows.find((row) => row.id === editingId)
        : rows.find(
            (row) =>
              row.wish_type === form.wish_type && row.status === form.status,
          ) ?? rows[0];
      if (next) startEdit(next);
      else startCreate();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete() {
    if (!editingId) return;
    setBusy(true);
    setError(null);
    try {
      await deleteWishlistItem(editingId);
      const rows = await reload();
      if (rows[0]) startEdit(rows[0]);
      else startCreate();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={styles.panel} aria-label="Wunsch bearbeiten">
      <div className={styles.head}>
        <h4 className={styles.title}>
          {items.length === 0 ? "Auf die Wunschliste" : "Wunsch bearbeiten"}
        </h4>
        {items.length > 0 && (
          <button type="button" className={styles.secondary} onClick={startCreate}>
            Weiterer Wunsch
          </button>
        )}
      </div>

      {items.length > 0 && (
        <div className={styles.chips}>
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              className={
                editingId === item.id ? `${styles.chip} ${styles.chipOn}` : styles.chip
              }
              onClick={() => startEdit(item)}
            >
              {WISH_TYPE_LABELS[item.wish_type]} · {WISH_STATUS_LABELS[item.status]}
            </button>
          ))}
        </div>
      )}

      <form className={styles.form} onSubmit={(event) => void onSubmit(event)}>
        <div className={styles.row}>
          <label className={styles.label}>
            Wunschtyp
            <select
              className={styles.select}
              value={form.wish_type}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  wish_type: event.target.value as WishlistWishType,
                }))
              }
            >
              {(Object.keys(WISH_TYPE_LABELS) as WishlistWishType[]).map((key) => (
                <option key={key} value={key}>
                  {WISH_TYPE_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.label}>
            Status
            <select
              className={styles.select}
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  status: event.target.value as WishlistStatus,
                }))
              }
            >
              {(Object.keys(WISH_STATUS_LABELS) as WishlistStatus[]).map((key) => (
                <option key={key} value={key}>
                  {WISH_STATUS_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className={styles.label}>
          Priorität (0–5)
          <input
            className={styles.input}
            type="number"
            min={0}
            max={5}
            value={form.priority}
            onChange={(event) =>
              setForm((current) => ({
                ...current,
                priority: Number(event.target.value) || 0,
              }))
            }
          />
        </label>

        <label className={styles.label}>
          Notiz
          <textarea
            className={styles.textarea}
            value={form.notes}
            onChange={(event) =>
              setForm((current) => ({ ...current, notes: event.target.value }))
            }
            placeholder="Quelle, Menge, Standort …"
          />
        </label>

        {error && <p className={styles.error}>{error}</p>}

        <div className={styles.actions}>
          <button className={styles.primary} type="submit" disabled={busy}>
            {editingId ? "Aktualisieren" : "Hinzufügen"}
          </button>
          {editingId && (
            <button
              type="button"
              className={styles.danger}
              disabled={busy}
              onClick={() => void onDelete()}
            >
              Von Wunschliste nehmen
            </button>
          )}
        </div>
      </form>
    </section>
  );
}
