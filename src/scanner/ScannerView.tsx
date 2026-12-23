"use client";

import { useEffect, useMemo, useRef, useState, useTransition, type FormEvent } from "react";
import { SearchFilters } from "@/components/search-filters";
import { FoodScopeToggle } from "@/components/FoodScopeToggle";
import { ProHint } from "@/components/ProHint";
import { SpeciesTransitLinks } from "@/components/SpeciesTransitLinks";
import { fetchIdentify, fetchScopeCounts, fetchSteckbrief } from "@/lib/catalog/client";
import { formatCount, type FoodScope } from "@/lib/catalog/scope";
import { emptySearchState, type SearchState } from "@/lib/filters";
import {
  filterScanMatches,
  type ScanMatch,
  type ScanResult,
} from "@/lib/scanner";
import type { SpeciesSteckbrief } from "@/lib/species";
import { useAppLocale } from "@/lib/use-app-locale";
import styles from "./scanner.module.css";

export function ScannerView() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [fileLabel, setFileLabel] = useState<string>("");
  const [query, setQuery] = useState("");
  const [scope, setScope] = useState<FoodScope>("fruits");
  const [result, setResult] = useState<ScanResult | null>(null);
  const [search, setSearch] = useState<SearchState>(emptySearchState());
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [steckbrief, setSteckbrief] = useState<SpeciesSteckbrief | null>(null);
  const [fruitsCount, setFruitsCount] = useState<number | null>(null);
  const [allCount, setAllCount] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const language = useAppLocale();

  const visibleMatches = useMemo(() => {
    if (!result) return [];
    return filterScanMatches(result.matches, search);
  }, [result, search]);

  useEffect(() => {
    fetchScopeCounts()
      .then((c) => {
        setFruitsCount(c.fruits);
        setAllCount(c.all);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visibleMatches.length === 0) {
      setSelectedId(null);
      return;
    }
    if (!selectedId || !visibleMatches.some((m) => m.id === selectedId)) {
      setSelectedId(visibleMatches[0].id);
    }
  }, [visibleMatches, selectedId]);

  const selected: ScanMatch | undefined = visibleMatches.find(
    (m) => m.id === selectedId,
  );

  useEffect(() => {
    if (!selected?.speciesId) {
      setSteckbrief(null);
      return;
    }
    let cancelled = false;
    fetchSteckbrief(selected.speciesId, { locale: language, includeMeta: false })
      .then((res) => {
        if (!cancelled) setSteckbrief(res.data);
      })
      .catch(() => {
        if (!cancelled) setSteckbrief(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selected?.speciesId, language]);

  function runIdentify(q: string, source: ScanResult["source"], label: string) {
    startTransition(async () => {
      setError(null);
      try {
        const live = await fetchIdentify({ q, scope, locale: language });
        const next: ScanResult = {
          source,
          label,
          matches: live.matches,
          createdAt: live.createdAt,
        };
        setResult(next);
        setSelectedId(live.matches[0]?.id ?? null);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Identifikation fehlgeschlagen");
        setResult(null);
      }
    });
  }

  function onPickFile(file: File | undefined) {
    if (!file) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    setFileLabel(file.name);
    const hint = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ");
    runIdentify(hint, "photo", file.name);
  }

  function onQuerySubmit(e: FormEvent) {
    e.preventDefault();
    const q = query.trim();
    if (!q) return;
    runIdentify(q, "query", q);
  }

  return (
    <>
      <div className={styles.scopeRow}>
        <FoodScopeToggle
          value={scope}
          onChange={setScope}
          fruitsCount={fruitsCount}
          allCount={allCount}
          disabled={pending}
        />
      </div>

      <section className={styles.stage} aria-label="Scan-Bereich">
        <div className={styles.viewfinder}>
          {previewUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={previewUrl} alt="Foto-Vorschau" className={styles.preview} />
          ) : (
            <div className={styles.placeholder}>
              <p className={styles.placeholderText}>
                Foto wählen oder Stichwort eingeben — Treffer aus dem Live-Katalog
                (Supabase).
              </p>
            </div>
          )}

          <div className={styles.actions}>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              capture="environment"
              className={styles.fileInput}
              onChange={(e) => onPickFile(e.target.files?.[0])}
            />
            <button
              type="button"
              className={styles.cta}
              onClick={() => inputRef.current?.click()}
              disabled={pending}
            >
              Foto wählen
            </button>
            {fileLabel && <span className={styles.fileName}>{fileLabel}</span>}
          </div>

          <form className={styles.queryForm} onSubmit={onQuerySubmit}>
            <label className={styles.queryLabel}>
              <span className={styles.srOnly}>Stichwort</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="z. B. Apfel, Birne, Feige …"
                className={styles.queryInput}
                autoComplete="off"
              />
            </label>
            <button type="submit" className={styles.secondaryCta} disabled={pending}>
              Identifizieren
            </button>
          </form>
        </div>
        <ProHint feature="Unbegrenzte Scans und Offline-Erkennung" compact />
      </section>

      <section className={styles.results} aria-label="Treffervorschau">
        <header className={styles.resultsHead}>
          <h2 className={styles.resultsTitle}>Treffer</h2>
          {result && (
            <p className={styles.resultsMeta}>
              {result.source === "photo" ? "Foto" : "Stichwort"}: {result.label} ·{" "}
              {formatCount(visibleMatches.length)} von {formatCount(result.matches.length)}
              {pending ? " · lädt …" : ""}
            </p>
          )}
        </header>

        {error && <p className={styles.empty}>{error}</p>}

        {!result && !error && (
          <p className={styles.empty}>Noch keine Scans — Foto oder Stichwort starten.</p>
        )}

        {result && visibleMatches.length === 0 && (
          <p className={styles.empty}>Keine Treffer für die aktuellen Nachfilter.</p>
        )}

        {visibleMatches.length > 0 && (
          <ul className={styles.matchList}>
            {visibleMatches.map((match) => {
              const active = selected?.id === match.id;
              return (
                <li key={match.id}>
                  <button
                    type="button"
                    className={
                      active
                        ? `${styles.matchItem} ${styles.matchItemActive}`
                        : styles.matchItem
                    }
                    onClick={() => setSelectedId(match.id)}
                  >
                    <span className={styles.matchTop}>
                      <span className={styles.matchName}>
                        {match.vernacularName ?? match.scientificName}
                      </span>
                      <span className={styles.confidence}>
                        {Math.round(match.confidence * 100)}%
                      </span>
                      {match.pro && <span className={styles.proBadge}>Pro</span>}
                    </span>
                    <span className={styles.matchMeta}>
                      {match.scientificName} · {match.reason}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {selected && (
          <div className={styles.detail}>
            <h3 className={styles.detailTitle}>
              {selected.vernacularName ?? selected.scientificName}
            </h3>
            <p className={styles.detailMeta}>
              {selected.scientificName}
              {steckbrief
                ? ` · ${steckbrief.family.scientific_name} / ${steckbrief.genus.scientific_name}`
                : ""}
            </p>
            {steckbrief?.profile.unique_feature && (
              <p className={styles.detailNotes}>{steckbrief.profile.unique_feature}</p>
            )}
            <SpeciesTransitLinks
              speciesId={selected.speciesId}
              genusName={steckbrief?.genus.scientific_name}
            />
          </div>
        )}
      </section>

      <section className={styles.filters}>
        <SearchFilters
          title="Nachfilter für Treffer"
          showProGates
          onChange={setSearch}
        />
      </section>
    </>
  );
}
