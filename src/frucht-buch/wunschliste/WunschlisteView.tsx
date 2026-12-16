"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ProHint } from "@/components/ProHint";
import { SpeciesQuickLinks } from "@/frucht-buch/SpeciesQuickLinks";
import { isSupabaseConfigured } from "@/lib/supabase/client";
import { listSteckbriefe } from "@/lib/species";
import {
  WISH_STATUS_LABELS,
  WISH_TYPE_LABELS,
  createWishlistItem,
  deleteWishlistItem,
  filterWishlist,
  listWishlist,
  updateWishlistItem,
  type WishlistInput,
  type WishlistItem,
  type WishlistStatus,
  type WishlistWishType,
} from "@/lib/wishlist";
import styles from "./wunschliste.module.css";

function emptyForm(speciesId: string): WishlistInput {
  return {
    species_id: speciesId,
    notes: "",
    priority: 1,
    wish_type: "fruit",
    status: "wanted",
  };
}

export function WunschlisteView() {
  const species = useMemo(() => listSteckbriefe(), []);
  const speciesById = useMemo(
    () => new Map(species.map((s) => [s.species.id, s])),
    [species],
  );
  const defaultSpeciesId = species[0]?.species.id ?? "";

  const [items, setItems] = useState<WishlistItem[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<WishlistInput>(emptyForm(defaultSpeciesId));
  const [query, setQuery] = useState("");
  const [wishType, setWishType] = useState<WishlistWishType | "all">("all");
  const [status, setStatus] = useState<WishlistStatus | "all">("all");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = useCallback(async () => {
    setItems(await listWishlist());
  }, []);

  useEffect(() => {
    void reload().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Laden fehlgeschlagen");
    });
  }, [reload]);

  useEffect(() => {
    if (!form.species_id && defaultSpeciesId) {
      setForm(emptyForm(defaultSpeciesId));
    }
  }, [defaultSpeciesId, form.species_id]);

  const visible = useMemo(
    () =>
      filterWishlist(items, {
        query,
        wish_type: wishType,
        status,
      }),
    [items, query, wishType, status],
  );

  function startCreate() {
    setEditingId(null);
    setForm(emptyForm(defaultSpeciesId));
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

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.species_id) {
      setError("Bitte eine Art wählen.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (editingId) await updateWishlistItem(editingId, form);
      else await createWishlistItem(form);
      await reload();
      startCreate();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Speichern fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Wunsch wirklich löschen?")) return;
    setBusy(true);
    setError(null);
    try {
      await deleteWishlistItem(id);
      if (editingId === id) startCreate();
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Löschen fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  async function setItemStatus(item: WishlistItem, next: WishlistStatus) {
    setBusy(true);
    setError(null);
    try {
      await updateWishlistItem(item.id, {
        species_id: item.species_id,
        notes: item.notes ?? "",
        priority: item.priority,
        wish_type: item.wish_type,
        status: next,
      });
      await reload();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status-Update fehlgeschlagen");
    } finally {
      setBusy(false);
    }
  }

  const selected = form.species_id ? speciesById.get(form.species_id) : undefined;

  return (
    <div className={styles.layout}>
      <section className={styles.panel}>
        <div className={styles.itemHead}>
          <h2 className={styles.panelTitle}>
            {editingId ? "Wunsch bearbeiten" : "Neuer Wunsch"}
          </h2>
          {editingId && (
            <button type="button" className={styles.secondary} onClick={startCreate}>
              Neu
            </button>
          )}
        </div>

        <p className={styles.status}>
          {isSupabaseConfigured()
            ? "Supabase bereit — wishlist_items mit RLS (nur eigene Einträge)."
            : "Lokaler Modus (localStorage). Später Sync über wishlist_items + RLS."}
        </p>

        <form className={styles.form} onSubmit={onSubmit}>
          <label className={styles.label}>
            Art
            <select
              className={styles.select}
              value={form.species_id}
              onChange={(e) =>
                setForm((f) => ({ ...f, species_id: e.target.value }))
              }
              required
            >
              {species.length === 0 && <option value="">Keine Arten</option>}
              {species.map((s) => (
                <option key={s.species.id} value={s.species.id}>
                  {s.species.scientific_name}
                </option>
              ))}
            </select>
          </label>

          <div className={styles.row2}>
            <label className={styles.label}>
              Wunschtyp
              <select
                className={styles.select}
                value={form.wish_type}
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    wish_type: e.target.value as WishlistWishType,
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
                onChange={(e) =>
                  setForm((f) => ({
                    ...f,
                    status: e.target.value as WishlistStatus,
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
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  priority: Number(e.target.value) || 0,
                }))
              }
            />
          </label>

          <label className={styles.label}>
            Notiz
            <textarea
              className={styles.textarea}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              placeholder="Quelle, Menge, Standort …"
            />
          </label>

          {selected && (
            <SpeciesQuickLinks
              speciesId={selected.species.id}
              genusName={selected.genus.scientific_name}
              compact
            />
          )}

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
                onClick={() => void onDelete(editingId)}
              >
                Löschen
              </button>
            )}
          </div>
        </form>

        <ProHint feature="Geteilte Wunschlisten und Prioritäten-Sync" compact />
      </section>

      <section className={styles.panel}>
        <h2 className={styles.panelTitle}>Wünsche ({visible.length})</h2>

        <div className={styles.filters}>
          <label className={styles.label}>
            Suche
            <input
              className={styles.input}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Notiz filtern …"
            />
          </label>
          <label className={styles.label}>
            Typ
            <select
              className={styles.select}
              value={wishType}
              onChange={(e) =>
                setWishType(e.target.value as WishlistWishType | "all")
              }
            >
              <option value="all">Alle</option>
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
              value={status}
              onChange={(e) =>
                setStatus(e.target.value as WishlistStatus | "all")
              }
            >
              <option value="all">Alle</option>
              {(Object.keys(WISH_STATUS_LABELS) as WishlistStatus[]).map((key) => (
                <option key={key} value={key}>
                  {WISH_STATUS_LABELS[key]}
                </option>
              ))}
            </select>
          </label>
        </div>

        {visible.length === 0 ? (
          <p className={styles.empty}>Keine Einträge für diese Filter.</p>
        ) : (
          <ul className={styles.list}>
            {visible.map((item) => {
              const linked = speciesById.get(item.species_id);
              const done = item.status === "done";
              return (
                <li
                  key={item.id}
                  className={[
                    styles.item,
                    editingId === item.id ? styles.itemActive : "",
                    done ? styles.itemDone : "",
                  ]
                    .filter(Boolean)
                    .join(" ")}
                >
                  <div className={styles.itemHead}>
                    <h3 className={styles.itemTitle}>
                      {linked?.species.scientific_name ?? item.species_id}
                    </h3>
                    <div className={styles.badges}>
                      <span className={styles.badge}>
                        {WISH_TYPE_LABELS[item.wish_type]}
                      </span>
                      <span
                        className={[
                          styles.badge,
                          item.status === "found" ? styles.badgeFound : "",
                          item.status === "done" ? styles.badgeDone : "",
                        ]
                          .filter(Boolean)
                          .join(" ")}
                      >
                        {WISH_STATUS_LABELS[item.status]}
                      </span>
                      <span className={styles.badge}>Prio {item.priority}</span>
                    </div>
                  </div>
                  {item.notes && <p className={styles.body}>{item.notes}</p>}
                  <p className={styles.meta}>
                    {new Date(item.updated_at).toLocaleString("de-DE")}
                  </p>
                  <div className={styles.itemActions}>
                    <button
                      type="button"
                      className={styles.secondary}
                      onClick={() => startEdit(item)}
                    >
                      Bearbeiten
                    </button>
                    {item.status !== "found" && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void setItemStatus(item, "found")}
                      >
                        Gefunden
                      </button>
                    )}
                    {item.status !== "done" && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void setItemStatus(item, "done")}
                      >
                        Erledigt
                      </button>
                    )}
                    {item.status !== "wanted" && (
                      <button
                        type="button"
                        className={styles.secondary}
                        disabled={busy}
                        onClick={() => void setItemStatus(item, "wanted")}
                      >
                        Wieder suchen
                      </button>
                    )}
                    <button
                      type="button"
                      className={styles.danger}
                      disabled={busy}
                      onClick={() => void onDelete(item.id)}
                    >
                      Löschen
                    </button>
                    <SpeciesQuickLinks
                      speciesId={item.species_id}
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
