"use client";

import { useEffect, useMemo, useState } from "react";
import { SpeciesTransitLinks } from "@/components/SpeciesTransitLinks";
import { getSteckbriefById } from "@/lib/species";
import type { FruitSpot } from "@/lib/spots";
import styles from "./SpotListView.module.css";

const PAGE_SIZE = 8;

function GlobeSearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden
    >
      <circle cx="10.25" cy="10.25" r="6.35" stroke="currentColor" strokeWidth="1.7" />
      <ellipse
        cx="10.25"
        cy="10.25"
        rx="2.55"
        ry="6.35"
        stroke="currentColor"
        strokeWidth="1.35"
      />
      <path
        d="M4.1 10.25h12.3M5.35 7.15h9.8M5.35 13.35h9.8"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
      />
      <circle
        cx="15.35"
        cy="15.2"
        r="4.05"
        fill="white"
        stroke="currentColor"
        strokeWidth="1.85"
      />
      <circle
        cx="15.35"
        cy="15.2"
        r="2.35"
        stroke="currentColor"
        strokeWidth="1.35"
        opacity="0.55"
      />
      <path
        d="M18.35 18.2 L21.15 21"
        stroke="currentColor"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
    </svg>
  );
}

function fruitInitials(label: string) {
  const parts = label.trim().split(/\s+/).slice(0, 2);
  return parts.map((p) => p[0]?.toUpperCase() ?? "").join("") || "·";
}

type SpotListViewProps = {
  open: boolean;
  spots: FruitSpot[];
  selectedId: string | null;
  totalCatalog: number;
  source: "supabase" | "demo";
  pending?: boolean;
  floating?: boolean;
  onClose: () => void;
  onSelect: (id: string) => void;
  onShowOnMap: (id: string) => void;
};

export function SpotListView({
  open,
  spots,
  selectedId,
  totalCatalog,
  source,
  pending,
  floating = false,
  onClose,
  onSelect,
  onShowOnMap,
}: SpotListViewProps) {
  const [page, setPage] = useState(0);
  const [localQuery, setLocalQuery] = useState("");
  const [detailId, setDetailId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setDetailId(null);
      return;
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        if (detailId) setDetailId(null);
        else onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, detailId, onClose]);

  useEffect(() => {
    setPage(0);
  }, [localQuery, spots]);

  const filtered = useMemo(() => {
    const q = localQuery.trim().toLowerCase();
    if (!q) return spots;
    return spots.filter((spot) => {
      const hay = [
        spot.label,
        spot.speciesName,
        spot.country,
        spot.continent,
        spot.notes,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [spots, localQuery]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  );
  const detail = detailId
    ? (spots.find((s) => s.id === detailId) ?? null)
    : null;
  const steckbrief = detail?.speciesId
    ? getSteckbriefById(detail.speciesId)
    : undefined;

  if (!open) return null;

  const shellClass = floating
    ? `${styles.shell} ${styles.shellFloating}`
    : styles.shell;

  return (
    <div
      className={shellClass}
      role="dialog"
      aria-modal={!floating}
      aria-label="Listenansicht"
    >
      <header className={styles.header}>
        <div className={styles.headerText}>
          <h2 className={styles.title}>Übersicht</h2>
          <p className={styles.subtitle}>
            {filtered.length} Spots · {totalCatalog} Katalogtreffer ·{" "}
            {source === "supabase" ? "Live" : "Demo"}
            {pending ? " · lädt …" : ""}
          </p>
        </div>
        <button
          type="button"
          className={styles.close}
          onClick={onClose}
          aria-label="Listenansicht schließen"
        >
          ×
        </button>
      </header>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          <span className={styles.searchIcon} aria-hidden>
            ⌕
          </span>
          <input
            type="search"
            value={localQuery}
            onChange={(e) => setLocalQuery(e.target.value)}
            placeholder="In der Liste filtern …"
            aria-label="Liste durchsuchen"
          />
        </label>
      </div>

      <div className={styles.scroll}>
        {pageItems.length === 0 ? (
          <p className={styles.empty}>Keine Spots für die aktuellen Filter.</p>
        ) : (
          <ul className={styles.list}>
            {pageItems.map((spot) => {
              const selected = spot.id === selectedId;
              return (
                <li key={spot.id}>
                  <div
                    className={
                      selected
                        ? `${styles.row} ${styles.rowSelected}`
                        : styles.row
                    }
                  >
                    <button
                      type="button"
                      className={styles.photo}
                      onClick={() => setDetailId(spot.id)}
                      aria-label={`${spot.label} öffnen`}
                    >
                      <span aria-hidden>{fruitInitials(spot.label)}</span>
                    </button>
                    <button
                      type="button"
                      className={styles.meta}
                      onClick={() => setDetailId(spot.id)}
                    >
                      <span className={styles.name}>{spot.label}</span>
                      <span className={styles.botanical}>
                        {spot.speciesName || "—"}
                      </span>
                      <span className={styles.badges}>
                        {spot.country ? (
                          <span className={styles.badge}>{spot.country}</span>
                        ) : null}
                        {spot.visibility === "private" ? (
                          <span className={styles.badgeMuted}>Privat</span>
                        ) : (
                          <span className={styles.badgeSoft}>Öffentlich</span>
                        )}
                      </span>
                    </button>
                    <div className={styles.actions}>
                      <button
                        type="button"
                        className={styles.mapBtn}
                        title="Auf der Map zeigen"
                        aria-label="Auf der Map zeigen"
                        onClick={() => onShowOnMap(spot.id)}
                      >
                        <GlobeSearchIcon className={styles.globeIcon} />
                      </button>
                      <button
                        type="button"
                        className={styles.chevron}
                        aria-label="Details öffnen"
                        onClick={() => setDetailId(spot.id)}
                      >
                        ›
                      </button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {filtered.length > PAGE_SIZE && (
        <footer className={styles.pager}>
          <button
            type="button"
            disabled={safePage <= 0}
            onClick={() => setPage((p) => Math.max(0, p - 1))}
          >
            Zurück
          </button>
          <span>
            {safePage * PAGE_SIZE + 1}–
            {Math.min(filtered.length, (safePage + 1) * PAGE_SIZE)} /{" "}
            {filtered.length}
          </span>
          <button
            type="button"
            disabled={safePage >= pageCount - 1}
            onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
          >
            Weiter
          </button>
        </footer>
      )}

      {detail && (
        <div className={styles.modalScrim} role="presentation">
          <div
            className={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-label={detail.label}
          >
            <header className={styles.modalHeader}>
              <div>
                <h3 className={styles.modalTitle}>{detail.label}</h3>
                <p className={styles.modalSub}>{detail.speciesName}</p>
              </div>
              <button
                type="button"
                className={styles.close}
                onClick={() => setDetailId(null)}
                aria-label="Detail schließen"
              >
                ×
              </button>
            </header>
            <div className={styles.modalBody}>
              <p>
                {detail.coords.lat.toFixed(3)}, {detail.coords.lng.toFixed(3)}
                {detail.country ? ` · ${detail.country}` : ""}
              </p>
              <p>Beobachtet: {detail.observedAt}</p>
              {detail.notes ? <p>{detail.notes}</p> : null}
              {steckbrief ? (
                <p>
                  {steckbrief.family.scientific_name} ·{" "}
                  {steckbrief.genus.scientific_name}
                </p>
              ) : null}
              {detail.speciesId ? (
                <SpeciesTransitLinks
                  speciesId={detail.speciesId}
                  genusName={steckbrief?.genus.scientific_name}
                  showMap={false}
                />
              ) : null}
              <button
                type="button"
                className={styles.primary}
                onClick={() => {
                  onSelect(detail.id);
                  onShowOnMap(detail.id);
                }}
              >
                Auf der Karte zeigen
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
