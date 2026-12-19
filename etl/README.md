# Fruitimap ETL (WCFP + WCVP)

Pipeline, die **WCVP** als taxonomisches Backbone (akzeptierte Namen + Synonyme) nutzt und **WCFP**-Nahrungspflanzen einliest, filtert und auf die Fruitimap-Tabellen abbildet.

## Quellen

| Dataset | Rolle | Download |
| --- | --- | --- |
| **WCVP** (World Checklist of Vascular Plants, Kew) | Backbone: Accepted/Synonym, Lifeform, Klima, TDWG-Verbreitung | [sftp.kew.org/WCVP](https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip) |
| **WCFP** (World Checklist of Food Plants 2026) | Essbare Taxa, Use-Flags, Lifeform, IUCN, IPNI | [Figshare 31441615](https://doi.org/10.6084/m9.figshare.31441615) |

Rohdaten liegen unter `data/raw/` (gitignored):

```text
data/raw/wcvp/wcvp_names.csv
data/raw/wcvp/wcvp_distribution.csv
data/raw/wcfp/WCFP.xlsx          # Sheet "WCFP" — oder WCFP.csv
```

## Setup

```bash
cd D:\fruitimap\etl
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
```

## Rohdaten automatisch laden

`fetch_sources.py` lädt, entpackt und legt die Dateien ohne manuelles Verschieben ab:

```bash
# Beide Quellen (Skip, wenn bereits vorhanden)
python fetch_sources.py

# Neu laden
python fetch_sources.py --force

# Nur eine Quelle
python fetch_sources.py --source wcvp
python fetch_sources.py --source wcfp

# Bei Ausfall der Direktdownloads: GBIF / iNaturalist als Stub-Fallback
python fetch_sources.py --allow-api-fallback
```

Verhalten:

- Fortschrittsanzeige (`tqdm`), Retry mit Backoff
- Vorhandene Zieldateien werden übersprungen (`--force` überschreibt)
- WCVP: Kew-URL + Archiv-Mirrors
- WCFP: Figshare-API löst die aktuelle `data-and-code.zip` / XLSX-URL auf
- Optional: API-Fallbacks schreiben Stubs nach `data/raw/` und Samples nach `data/raw/fallback/`

## Lauf

```bash
# Frucht-Filter aktiv (Default)
python ingest_wcfp_wcvp.py

# Zuerst Rohdaten holen, dann ingestieren
python ingest_wcfp_wcvp.py --fetch
python ingest_wcfp_wcvp.py --fetch --force-fetch
python ingest_wcfp_wcvp.py --fetch --allow-api-fallback --limit 500

# Smoke-Test mit wenigen Zeilen
python ingest_wcfp_wcvp.py --limit 500

# Alle WCFP-Nahrungspflanzen (ohne Frucht-Filter)
python ingest_wcfp_wcvp.py --all-food-plants
```

Optionale Pfad-Overrides: `--wcvp-dir`, `--wcfp-dir`, `--out-dir`.

## Frucht-Filter

Ziel von Fruitimap sind **essbare Früchte und Samenmäntel (Arille)**, nicht reine Blatt-/Wurzelgemüse.

Das Skript scannt WCFP-Textfelder (u. a. `taxon_name_accepted`, `human_food`, `references_food`, `lifeform`, optional `part_used`) mit Heuristiken:

- **Include-Signale:** fruit, berry, aril, nut, drupe, …
- **Exclude-Signale (ohne Frucht-Treffer):** leaf, root, tuber, rhizome, greens, …

Unklare Treffer bleiben als Kandidaten (`filter_reason = unknown_keep_for_review`) und landen in `species_profiles.csv`; klare Nicht-Früchte in `wcfp_rejected_non_fruit.csv`.

Die Heuristik ist absichtlich konservativ und soll später durch kuratierte Part-Used-Listen ersetzt/ergänzt werden.

## Mapping → Fruitimap-Schema

| Fruitimap | Quelle |
| --- | --- |
| `families` / `genera` / `species` | WCVP Accepted (`family`, `genus`, `taxon_name`, Rank) |
| `taxonomic_synonyms` | WCVP `taxon_status = Synonym` → `accepted_plant_name_id` |
| `species_regions` | WCVP Distribution (TDWG L1/L2/L3, native/introduced) |
| `species_profiles.where_to_find` | Platzhalter (Anreicherung geplant) |
| `species_profiles.distribution` | aggregierte TDWG-Areas |
| `species_profiles.growth_forms` | WCFP `lifeform` + WCVP `lifeform_description` → `tree`/`shrub`/`climber`/`creeper` |
| `species_profiles.usda_hardiness_zones` | Regex auf WCVP `climate_description` (falls Zonen genannt); sonst leer |
| `species_profiles.uses` / `used_parts` | WCFP Human-Food + Frucht-Filter-Guess |
| `species_profiles.rarity` | WCFP IUCN-Code → `rare`/`uncommon`/`common` |
| `colors`, `tastes`, `size`, `shelf_life`, `seed_count`, `unique_feature` | Staging-Spalten (leer) — manuelle/sekundäre Quellen |
| `data_tier` / `review_status` | Tier 1 = Top-Arten; fehlende Filter-Tags = `needs_review` (siehe `docs/data-tiers.md`) |
| `species_media` | Batch-Schema in `etl/MEDIA_BATCH.md` (Quelle, Lizenz, Taxon-ID) |

Join-Schlüssel im Staging: `wcvp_plant_name_id`, `ipni_id`, `scientific_name` (UUIDs entstehen beim späteren Supabase-Load).

## Ausgabe

```text
etl/output/
  families.csv
  genera.csv
  species.csv
  taxonomic_synonyms.csv
  species_regions.csv
  species_profiles.csv
  wcfp_rejected_non_fruit.csv   # nur Staging, kein Upload
  ingest_summary.json
  upload_summary.json           # nach upload_to_supabase.py
```

## Upload nach Supabase

`upload_to_supabase.py` lädt die Staging-CSVs **idempotent** (Upsert über Unique-Keys) in die Tabellen aus `supabase/migrations/001_fruitimap_schema.sql`.

Voraussetzungen in `.env` (Repo-Root):

```env
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
```

(`NEXT_PUBLIC_SUPABASE_URL` wird als Fallback für die URL akzeptiert.)

```bash
# Testlauf ohne Schreibzugriff
python upload_to_supabase.py --dry-run

# Smoke-Test: nur erste 50 Species (+ abhängige Zeilen)
python upload_to_supabase.py --dry-run --limit 50

# Vollständiger Upsert
python upload_to_supabase.py

# Nur Teilschritte
python upload_to_supabase.py --only families,genera,species
```

Upsert-Schlüssel:

| Tabelle | `on_conflict` |
| --- | --- |
| `families` | `scientific_name` |
| `genera` | `scientific_name` |
| `species` | `scientific_name` |
| `taxonomic_synonyms` | `species_id,synonym_name` |
| `regions` | `region_type,name` |
| `species_regions` | `species_id,region_id,relation` |
| `species_profiles` | `species_id` |

Reihenfolge: Taxonomie → Regionen → Profile. Staging-Join über `wcvp_plant_name_id` / `scientific_name`; DB-UUIDs entstehen beim Upsert.

## Nächste Schritte

1. `python fetch_sources.py` bzw. `python ingest_wcfp_wcvp.py --fetch --limit 500`
2. Schema in Supabase anwenden, dann `python upload_to_supabase.py --dry-run` und anschließend ohne Flag hochladen
3. Frucht-Filter mit kuratierter Part-Used-Liste schärfen
4. USDA-Zonen und Geschmack/Farbe aus Sekundärquellen anreichern
5. Migration `003_data_tiers_media_provenance.sql` anwenden
6. Medien über `etl/MEDIA_BATCH.md` vorbereiten
