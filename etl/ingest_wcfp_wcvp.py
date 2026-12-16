#!/usr/bin/env python3
"""
Fruitimap ETL: WCVP (taxonomisches Backbone) + WCFP (Nahrungs-/Nutzpflanzen).

Ziel:
  - akzeptierte Namen und Synonyme aus WCVP
  - WCFP-Taxa einlesen und an WCVP anbinden (IPNI / Name)
  - Frucht-Filter vorbereiten (essbare Fruechte/Samenmaentel vs. Blatt-/Wurzelpflanzen)
  - Zielfelder fuer Geografie, Verbreitung, Wuchsform, USDA-Zonen und weitere
    Suchfilter/Merkmale auf das Fruitimap-Schema abbilden

Rohdaten (nicht versioniert):
  data/raw/wcvp/wcvp_names.csv          # pipe-delimited, Kew WCVP
  data/raw/wcvp/wcvp_distribution.csv   # pipe-delimited, Kew WCVP
  data/raw/wcfp/WCFP.xlsx               # Sheet "WCFP" (oder WCFP.csv)

Ausgabe:
  etl/output/families.csv
  etl/output/genera.csv
  etl/output/species.csv
  etl/output/taxonomic_synonyms.csv
  etl/output/species_regions.csv
  etl/output/species_profiles.csv
  etl/output/ingest_summary.json
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path
from typing import Any

import pandas as pd

# ---------------------------------------------------------------------------
# Pfade
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parents[1]
RAW_WCVP = ROOT / "data" / "raw" / "wcvp"
RAW_WCFP = ROOT / "data" / "raw" / "wcfp"
OUT_DIR = Path(__file__).resolve().parent / "output"

WCVP_NAMES = RAW_WCVP / "wcvp_names.csv"
WCVP_DIST = RAW_WCVP / "wcvp_distribution.csv"
WCFP_XLSX = RAW_WCFP / "WCFP.xlsx"
WCFP_CSV = RAW_WCFP / "WCFP.csv"

# ---------------------------------------------------------------------------
# Frucht-Filter: Heuristiken fuer essbare Fruechte / Samenmaentel
# vs. reine Blatt-/Wurzel-/Knollenpflanzen (ohne Fruchtnutzung)
# ---------------------------------------------------------------------------
FRUIT_INCLUDE_PATTERNS = [
    r"\bfruit",
    r"\bberry\b",
    r"\bberries\b",
    r"\baril",
    r"\bsamenmantel",
    r"\bnut\b",
    r"\bnuts\b",
    r"\bdrupe\b",
    r"\bpome\b",
    r"\bcitrus\b",
    r"\bmango\b",
    r"\bbanana\b",
    r"\bfig\b",
    r"\bgrape\b",
    r"\bapple\b",
    r"\bpeach\b",
    r"\bplum\b",
    r"\bcherry\b",
    r"\bavocado\b",
    r"\bdate\b",
    r"\bpapaya\b",
    r"\bguava\b",
    r"\bpassion\b",
    r"\bpomegranate\b",
    r"\bmelon\b",
    r"\bcoconut\b",
    r"\bolive\b",
]

LEAF_ROOT_ONLY_PATTERNS = [
    r"\bleaf\b",
    r"\bleaves\b",
    r"\bfoliage\b",
    r"\broot\b",
    r"\broots\b",
    r"\btuber\b",
    r"\btubers\b",
    r"\brhizome\b",
    r"\bbulb\b",
    r"\bstem\b",
    r"\bshoot\b",
    r"\bgreens?\b",
    r"\bleafy vegetable",
]

# Spalten in WCFP, die fuer Part-/Use-Heuristik ausgewertet werden (falls vorhanden)
WCFP_TEXT_SCAN_COLUMNS = [
    "taxon_name_accepted",
    "human_food",
    "references_food",
    "references_all",
    "lifeform",
    "notes",
    "part_used",
    "used_parts",
    "food_part",
    "use_detail",
]

# WCVP lifeform_description -> Fruitimap growth_form enum
GROWTH_FORM_MAP: dict[str, str] = {
    "tree": "tree",
    "shrub": "shrub",
    "subshrub": "shrub",
    "climber": "climber",
    "liana": "climber",
    "vine": "climber",
    "scrambler": "climber",
    "creeper": "creeper",
    "herb": "creeper",  # konservativ; oft kriechend/niedrig – ggf. spaeter verfeinern
}

TDWG_L1_TO_CONTINENT = {
    "1": "Europe",
    "2": "Africa",
    "3": "Asia-Temperate",
    "4": "Asia-Tropical",
    "5": "Australasia",
    "6": "Pacific",
    "7": "Northern America",
    "8": "Southern America",
    "9": "Antarctic",
}


# ---------------------------------------------------------------------------
# IO
# ---------------------------------------------------------------------------
def require_file(path: Path, hint: str) -> None:
    if not path.exists():
        raise FileNotFoundError(f"Fehlende Rohdaten: {path}\n{hint}")


def load_wcvp_names(path: Path) -> pd.DataFrame:
    require_file(
        path,
        "WCVP herunterladen: https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip "
        "und wcvp_names.csv nach data/raw/wcvp/ legen.",
    )
    df = pd.read_csv(
        path,
        sep="|",
        dtype=str,
        encoding="utf-8",
        low_memory=False,
    )
    df.columns = [c.strip().lower() for c in df.columns]
    return df


def load_wcvp_distribution(path: Path) -> pd.DataFrame:
    require_file(
        path,
        "WCVP-ZIP entpacken und wcvp_distribution.csv nach data/raw/wcvp/ legen.",
    )
    df = pd.read_csv(
        path,
        sep="|",
        dtype=str,
        encoding="utf-8",
        low_memory=False,
    )
    df.columns = [c.strip().lower() for c in df.columns]
    return df


def load_wcfp(xlsx_path: Path, csv_path: Path) -> pd.DataFrame:
    if xlsx_path.exists():
        # Sheet-Name laut Data descriptors typischerweise "WCFP"
        xl = pd.ExcelFile(xlsx_path)
        sheet = "WCFP" if "WCFP" in xl.sheet_names else xl.sheet_names[0]
        df = pd.read_excel(xlsx_path, sheet_name=sheet, dtype=str)
    elif csv_path.exists():
        df = pd.read_csv(csv_path, dtype=str, encoding="utf-8", low_memory=False)
    else:
        raise FileNotFoundError(
            f"WCFP nicht gefunden. Erwartet:\n  {xlsx_path}\n  oder {csv_path}\n"
            "Quelle: https://doi.org/10.6084/m9.figshare.31441615"
        )
    df.columns = [c.strip() for c in df.columns]
    # Normalisierte Lookup-Spalten
    lower_map = {c.lower(): c for c in df.columns}
    df.attrs["col_by_lower"] = lower_map
    return df


def col(df: pd.DataFrame, *candidates: str) -> str | None:
    """Erste vorhandene Spalte (case-insensitive)."""
    lower_map: dict[str, str] = df.attrs.get("col_by_lower") or {
        c.lower(): c for c in df.columns
    }
    for name in candidates:
        if name.lower() in lower_map:
            return lower_map[name.lower()]
    return None


# ---------------------------------------------------------------------------
# Taxonomie (WCVP Backbone)
# ---------------------------------------------------------------------------
def build_accepted_index(wcvp: pd.DataFrame) -> pd.DataFrame:
    """Akzeptierte Arten/Infraspezies als Backbone."""
    status = wcvp["taxon_status"].fillna("").str.strip()
    accepted = wcvp[status.isin(["Accepted", "Provisionally Accepted"])].copy()
    # Species-Level bevorzugen; Infraspezifika behalten (rank)
    return accepted


def build_synonym_rows(wcvp: pd.DataFrame, accepted: pd.DataFrame) -> pd.DataFrame:
    """Synonyme -> accepted_plant_name_id."""
    syn = wcvp[wcvp["taxon_status"].fillna("").str.strip() == "Synonym"].copy()
    if syn.empty:
        return pd.DataFrame(
            columns=["accepted_plant_name_id", "synonym_name", "authorship", "synonym_type"]
        )

    id_col = "accepted_plant_name_id"
    syn = syn[syn[id_col].notna() & (syn[id_col].astype(str).str.len() > 0)]
    accepted_ids = set(accepted["plant_name_id"].astype(str))
    syn = syn[syn[id_col].astype(str).isin(accepted_ids)]

    name_col = "taxon_name" if "taxon_name" in syn.columns else None
    author_col = "primary_author" if "primary_author" in syn.columns else None

    out = pd.DataFrame(
        {
            "accepted_plant_name_id": syn[id_col].astype(str),
            "synonym_name": syn[name_col] if name_col else "",
            "authorship": syn[author_col] if author_col else "",
            "synonym_type": "heterotypic",
        }
    )
    return out.drop_duplicates(subset=["accepted_plant_name_id", "synonym_name"])


def scientific_binomial(row: pd.Series) -> str:
    genus = str(row.get("genus") or "").strip()
    species = str(row.get("species") or "").strip()
    if genus and species:
        return f"{genus} {species}"
    return str(row.get("taxon_name") or "").strip()


# ---------------------------------------------------------------------------
# Frucht-Filter
# ---------------------------------------------------------------------------
def _compile(patterns: list[str]) -> re.Pattern[str]:
    return re.compile("|".join(patterns), re.IGNORECASE)


_FRUIT_RE = _compile(FRUIT_INCLUDE_PATTERNS)
_LEAF_ROOT_RE = _compile(LEAF_ROOT_ONLY_PATTERNS)


def fruit_filter_row(text: str) -> dict[str, Any]:
    """
    Klassifiziert einen Taxon-Textblob.
    Returns:
      is_fruit_candidate, used_parts_guess, filter_reason
    """
    blob = text or ""
    has_fruit = bool(_FRUIT_RE.search(blob))
    has_leaf_root = bool(_LEAF_ROOT_RE.search(blob))

    used_parts: list[str] = []
    if has_fruit:
        used_parts.append("fruit")
        if re.search(r"\baril", blob, re.I):
            used_parts.append("aril")
        if re.search(r"\bnut", blob, re.I):
            used_parts.append("seed")
    if has_leaf_root:
        if re.search(r"\bleaf|\bleaves|\bfoliage|\bgreens?", blob, re.I):
            used_parts.append("leaf")
        if re.search(r"\broot|\btuber|\brhizome|\bbulb", blob, re.I):
            used_parts.append("root")

    if has_fruit:
        return {
            "is_fruit_candidate": True,
            "used_parts_guess": sorted(set(used_parts)),
            "filter_reason": "fruit_or_aril_signal",
        }
    if has_leaf_root and not has_fruit:
        return {
            "is_fruit_candidate": False,
            "used_parts_guess": sorted(set(used_parts)),
            "filter_reason": "leaf_or_root_only_signal",
        }
    # Unklar: als Kandidat markieren, manuell nachziehen
    return {
        "is_fruit_candidate": True,
        "used_parts_guess": [],
        "filter_reason": "unknown_keep_for_review",
    }


def apply_fruit_filter(wcfp: pd.DataFrame) -> pd.DataFrame:
    scan_cols = []
    for c in WCFP_TEXT_SCAN_COLUMNS:
        real = col(wcfp, c)
        if real:
            scan_cols.append(real)

    if not scan_cols:
        # Fallback: alle object-Spalten
        scan_cols = [c for c in wcfp.columns if wcfp[c].dtype == object]

    texts = (
        wcfp[scan_cols]
        .fillna("")
        .astype(str)
        .agg(" ".join, axis=1)
    )
    results = texts.map(fruit_filter_row)
    meta = pd.DataFrame(list(results))
    out = pd.concat([wcfp.reset_index(drop=True), meta], axis=1)
    return out


# ---------------------------------------------------------------------------
# Mapping -> Fruitimap-Zielfelder
# ---------------------------------------------------------------------------
def map_growth_forms(lifeform: str | None, wcvp_lifeform: str | None) -> list[str]:
    blob = f"{lifeform or ''} {wcvp_lifeform or ''}".lower()
    found: list[str] = []
    for key, value in GROWTH_FORM_MAP.items():
        if key in blob and value not in found:
            found.append(value)
    return found


def map_usda_zones(climate: str | None) -> list[int]:
    """
    Platzhalter: WCVP climate_description enthaelt oft tropisch/subtropisch/temperiert,
    selten explizite USDA-Zonen. Regex faengt 'zone 9-11' o.ae. falls vorhanden.
    """
    if not climate:
        return []
    text = str(climate)
    zones: set[int] = set()
    for match in re.finditer(
        r"(?:usda\s*)?zones?\s*(\d{1,2})\s*[-–to]+\s*(\d{1,2})",
        text,
        flags=re.I,
    ):
        a, b = int(match.group(1)), int(match.group(2))
        for z in range(min(a, b), max(a, b) + 1):
            if 1 <= z <= 13:
                zones.add(z)
    for match in re.finditer(r"(?:usda\s*)?zone\s*(\d{1,2})", text, flags=re.I):
        z = int(match.group(1))
        if 1 <= z <= 13:
            zones.add(z)
    return sorted(zones)


def map_rarity(red_list: str | None) -> str | None:
    if not red_list:
        return None
    code = str(red_list).strip().upper()
    mapping = {
        "EX": "rare",
        "EW": "rare",
        "CR": "rare",
        "EN": "rare",
        "VU": "uncommon",
        "NT": "uncommon",
        "LC": "common",
        "DD": None,
    }
    return mapping.get(code)


def distribution_relation(row: pd.Series) -> str:
    if str(row.get("extinct", "")).strip() in {"1", "true", "True", "yes"}:
        return "distribution"
    if str(row.get("introduced", "")).strip() in {"1", "true", "True", "yes"}:
        return "introduced"
    if str(row.get("location_doubtful", "")).strip() in {"1", "true", "True", "yes"}:
        return "distribution"
    return "native"


def build_species_profiles(
    fruit_df: pd.DataFrame,
    wcvp_accepted: pd.DataFrame,
) -> pd.DataFrame:
    """Mappt Frucht-Kandidaten auf species_profiles-Zielfelder."""
    ipni_col = col(fruit_df, "IPNIID_accepted", "ipniid_accepted", "ipni_id", "ipni")
    name_col = col(fruit_df, "taxon_name_accepted", "taxon_name", "accepted_name")
    life_col = col(fruit_df, "lifeform", "life_form")
    red_col = col(fruit_df, "red_list_category_code", "iucn", "red_list")
    human_food_col = col(fruit_df, "human_food")

    wcvp_by_ipni = {}
    if "ipni_id" in wcvp_accepted.columns:
        for _, row in wcvp_accepted.iterrows():
            key = str(row.get("ipni_id") or "").strip()
            if key:
                wcvp_by_ipni[key] = row

    wcvp_by_name = {}
    for _, row in wcvp_accepted.iterrows():
        key = str(row.get("taxon_name") or scientific_binomial(row)).strip().lower()
        if key:
            wcvp_by_name[key] = row

    records: list[dict[str, Any]] = []
    for _, row in fruit_df.iterrows():
        if not bool(row.get("is_fruit_candidate")):
            continue

        ipni = str(row[ipni_col]).strip() if ipni_col else ""
        taxon_name = str(row[name_col]).strip() if name_col else ""
        wcvp_row = wcvp_by_ipni.get(ipni) if ipni else None
        if wcvp_row is None and taxon_name:
            wcvp_row = wcvp_by_name.get(taxon_name.lower())

        lifeform = str(row[life_col]) if life_col and pd.notna(row[life_col]) else None
        wcvp_life = None
        climate = None
        plant_name_id = None
        family = None
        genus = None
        if wcvp_row is not None:
            wcvp_life = wcvp_row.get("lifeform_description")
            climate = wcvp_row.get("climate_description")
            plant_name_id = wcvp_row.get("plant_name_id")
            family = wcvp_row.get("family")
            genus = wcvp_row.get("genus")

        used_parts = row.get("used_parts_guess") or []
        if isinstance(used_parts, str):
            used_parts = [used_parts]

        uses: list[str] = ["human_food"]
        if human_food_col and pd.notna(row.get(human_food_col)):
            uses.append(str(row[human_food_col]).strip())

        records.append(
            {
                # Join-Schluessel (Staging; DB-UUIDs entstehen beim Load)
                "wcvp_plant_name_id": plant_name_id,
                "ipni_id": ipni or None,
                "scientific_name": taxon_name or (
                    scientific_binomial(wcvp_row) if wcvp_row is not None else None
                ),
                "family": family or (row.get(col(fruit_df, "family")) if col(fruit_df, "family") else None),
                "genus": genus,
                # species_profiles Felder
                "where_to_find": None,  # spaeter aus Regionen/POWO anreichern
                "distribution": None,  # aggregierter Text aus species_regions
                "usda_hardiness_zones": map_usda_zones(climate),
                "growth_forms": map_growth_forms(lifeform, wcvp_life),
                "colors": [],
                "size_label": None,
                "fruit_size_cm_min": None,
                "fruit_size_cm_max": None,
                "plant_height_m_min": None,
                "plant_height_m_max": None,
                "tastes": [],
                "uses": sorted({u for u in uses if u}),
                "used_parts": used_parts,
                "shelf_life_days_min": None,
                "shelf_life_days_max": None,
                "storage_notes": None,
                "seed_count_min": None,
                "seed_count_max": None,
                "seed_count_notes": None,
                "rarity": map_rarity(str(row[red_col]) if red_col and pd.notna(row.get(red_col)) else None),
                "unique_feature": None,
                "related_species_ids": [],
                "filter_reason": row.get("filter_reason"),
                "wcvp_climate_description": climate,
                "wcvp_lifeform_description": wcvp_life,
                "wcfp_lifeform": lifeform,
            }
        )

    return pd.DataFrame.from_records(records)


def build_taxonomy_tables(profiles: pd.DataFrame, wcvp_accepted: pd.DataFrame) -> tuple[pd.DataFrame, pd.DataFrame, pd.DataFrame]:
    ids = set(profiles["wcvp_plant_name_id"].dropna().astype(str))
    subset = wcvp_accepted[wcvp_accepted["plant_name_id"].astype(str).isin(ids)].copy()
    if subset.empty and not profiles.empty:
        # Fallback: ueber scientific_name
        names = set(profiles["scientific_name"].dropna().str.lower())
        subset = wcvp_accepted[
            wcvp_accepted["taxon_name"].fillna("").str.lower().isin(names)
        ].copy()

    families = (
        subset[["family"]]
        .dropna()
        .drop_duplicates()
        .rename(columns={"family": "scientific_name"})
    )
    families["name_de"] = None
    families["name_en"] = None

    genera = (
        subset[["family", "genus"]]
        .dropna()
        .drop_duplicates()
        .rename(columns={"genus": "scientific_name", "family": "family_scientific_name"})
    )

    species = pd.DataFrame(
        {
            "wcvp_plant_name_id": subset["plant_name_id"],
            "genus_scientific_name": subset["genus"],
            "scientific_name": subset["taxon_name"],
            "authorship": subset["primary_author"] if "primary_author" in subset.columns else None,
            "rank": subset["taxon_rank"].fillna("Species").str.lower(),
            "is_accepted": True,
            "ipni_id": subset["ipni_id"] if "ipni_id" in subset.columns else None,
        }
    )
    return families, genera, species


def build_species_regions(
    profiles: pd.DataFrame,
    dist: pd.DataFrame,
) -> pd.DataFrame:
    ids = set(profiles["wcvp_plant_name_id"].dropna().astype(str))
    d = dist[dist["plant_name_id"].astype(str).isin(ids)].copy()
    if d.empty:
        return pd.DataFrame(
            columns=[
                "wcvp_plant_name_id",
                "continent",
                "region",
                "area",
                "area_code_l3",
                "relation",
                "notes",
            ]
        )

    rows = []
    for _, row in d.iterrows():
        continent = row.get("continent") or TDWG_L1_TO_CONTINENT.get(
            str(row.get("continent_code_l1") or "").strip(), None
        )
        rows.append(
            {
                "wcvp_plant_name_id": row.get("plant_name_id"),
                "continent": continent,
                "region": row.get("region"),
                "area": row.get("area"),
                "area_code_l3": row.get("area_code_l3"),
                "relation": distribution_relation(row),
                "notes": None,
            }
        )
    return pd.DataFrame(rows)


def enrich_distribution_text(profiles: pd.DataFrame, regions: pd.DataFrame) -> pd.DataFrame:
    if regions.empty or profiles.empty:
        return profiles
    agg = (
        regions.groupby("wcvp_plant_name_id")["area"]
        .apply(lambda s: ", ".join(sorted({str(x) for x in s.dropna().unique()})))
        .rename("distribution")
    )
    out = profiles.copy()
    out = out.drop(columns=["distribution"], errors="ignore")
    out = out.merge(agg, how="left", left_on="wcvp_plant_name_id", right_index=True)
    return out


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------
def resolve_paths(
    wcvp_dir: Path | None = None,
    wcfp_dir: Path | None = None,
    out_dir: Path | None = None,
) -> dict[str, Path]:
    """Absolute Pfade aus Defaults oder CLI-Overrides."""
    wcvp = (wcvp_dir or RAW_WCVP).expanduser().resolve()
    wcfp = (wcfp_dir or RAW_WCFP).expanduser().resolve()
    out = (out_dir or OUT_DIR).expanduser().resolve()
    return {
        "wcvp_dir": wcvp,
        "wcfp_dir": wcfp,
        "out_dir": out,
        "wcvp_names": wcvp / "wcvp_names.csv",
        "wcvp_distribution": wcvp / "wcvp_distribution.csv",
        "wcfp_xlsx": wcfp / "WCFP.xlsx",
        "wcfp_csv": wcfp / "WCFP.csv",
    }


def run(
    fruit_only: bool = True,
    limit: int | None = None,
    wcvp_dir: Path | None = None,
    wcfp_dir: Path | None = None,
    out_dir: Path | None = None,
) -> dict[str, Any]:
    if limit is not None and limit < 1:
        raise ValueError("--limit muss eine positive Ganzzahl sein (>= 1).")

    paths = resolve_paths(wcvp_dir=wcvp_dir, wcfp_dir=wcfp_dir, out_dir=out_dir)
    paths["out_dir"].mkdir(parents=True, exist_ok=True)
    paths["wcvp_dir"].mkdir(parents=True, exist_ok=True)
    paths["wcfp_dir"].mkdir(parents=True, exist_ok=True)

    print(f"ROOT={ROOT}")
    print(f"WCVP={paths['wcvp_dir']}")
    print(f"WCFP={paths['wcfp_dir']}")
    print(f"OUT={paths['out_dir']}")
    if limit is not None:
        print(f"--limit={limit} (nur erste N WCFP-Zeilen)")

    print("Lade WCVP names …")
    wcvp = load_wcvp_names(paths["wcvp_names"])
    accepted = build_accepted_index(wcvp)
    synonyms = build_synonym_rows(wcvp, accepted)

    print("Lade WCVP distribution …")
    dist = load_wcvp_distribution(paths["wcvp_distribution"])

    print("Lade WCFP …")
    wcfp = load_wcfp(paths["wcfp_xlsx"], paths["wcfp_csv"])
    if limit is not None:
        wcfp = wcfp.head(limit)

    print("Wende Frucht-Filter an …")
    wcfp_f = apply_fruit_filter(wcfp)
    candidates = wcfp_f[wcfp_f["is_fruit_candidate"]] if fruit_only else wcfp_f
    rejected = wcfp_f[~wcfp_f["is_fruit_candidate"]]

    print("Mappe species_profiles …")
    profiles = build_species_profiles(candidates, accepted)
    families, genera, species = build_taxonomy_tables(profiles, accepted)
    regions = build_species_regions(profiles, dist)
    profiles = enrich_distribution_text(profiles, regions)

    # Synonyme nur fuer gemappte akzeptierte IDs
    syn_out = synonyms[
        synonyms["accepted_plant_name_id"].astype(str).isin(
            set(profiles["wcvp_plant_name_id"].dropna().astype(str))
        )
    ]

    # Schreiben
    out = paths["out_dir"]
    families.to_csv(out / "families.csv", index=False)
    genera.to_csv(out / "genera.csv", index=False)
    species.to_csv(out / "species.csv", index=False)
    syn_out.to_csv(out / "taxonomic_synonyms.csv", index=False)
    regions.to_csv(out / "species_regions.csv", index=False)
    profiles.to_csv(out / "species_profiles.csv", index=False)
    rejected.to_csv(out / "wcfp_rejected_non_fruit.csv", index=False)

    summary = {
        "limit": limit,
        "fruit_only": fruit_only,
        "wcfp_rows": int(len(wcfp_f)),
        "fruit_candidates": int(candidates["is_fruit_candidate"].sum())
        if "is_fruit_candidate" in candidates.columns
        else int(len(candidates)),
        "rejected_non_fruit": int(len(rejected)),
        "profiles": int(len(profiles)),
        "families": int(len(families)),
        "genera": int(len(genera)),
        "species": int(len(species)),
        "synonyms": int(len(syn_out)),
        "species_regions": int(len(regions)),
        "paths": {k: str(v) for k, v in paths.items()},
        "output_dir": str(out),
        "field_map": {
            "geography": ["species_regions.continent", "species_regions.area", "profiles.where_to_find"],
            "distribution": ["profiles.distribution", "species_regions.relation"],
            "growth_form": ["profiles.growth_forms"],
            "usda_zones": ["profiles.usda_hardiness_zones"],
            "tastes": ["profiles.tastes"],
            "uses": ["profiles.uses"],
            "used_parts": ["profiles.used_parts"],
            "rarity": ["profiles.rarity"],
            "colors_size_shelf_seeds_unique": [
                "profiles.colors",
                "profiles.size_label",
                "profiles.fruit_size_cm_*",
                "profiles.shelf_life_days_*",
                "profiles.seed_count_*",
                "profiles.unique_feature",
            ],
        },
    }
    (out / "ingest_summary.json").write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Fruitimap ETL: WCFP + WCVP ingest")
    p.add_argument(
        "--all-food-plants",
        action="store_true",
        help="Frucht-Filter deaktivieren (alle WCFP-Taxa behalten)",
    )
    p.add_argument(
        "--limit",
        type=int,
        default=None,
        metavar="N",
        help="Nur die ersten N WCFP-Zeilen verarbeiten (Smoke-Test, N >= 1)",
    )
    p.add_argument(
        "--wcvp-dir",
        type=Path,
        default=None,
        help=f"Ordner mit wcvp_names.csv / wcvp_distribution.csv (Default: {RAW_WCVP})",
    )
    p.add_argument(
        "--wcfp-dir",
        type=Path,
        default=None,
        help=f"Ordner mit WCFP.xlsx oder WCFP.csv (Default: {RAW_WCFP})",
    )
    p.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help=f"Ausgabeordner (Default: {OUT_DIR})",
    )
    p.add_argument(
        "--fetch",
        action="store_true",
        help="Vor dem Ingest Rohdaten via fetch_sources.py laden (falls fehlend)",
    )
    p.add_argument(
        "--force-fetch",
        action="store_true",
        help="Mit --fetch: vorhandene Rohdaten neu herunterladen",
    )
    p.add_argument(
        "--allow-api-fallback",
        action="store_true",
        help="Mit --fetch: bei Download-Fehler GBIF/iNaturalist-Stubs erlauben",
    )
    return p.parse_args(argv)


def maybe_fetch(
    *,
    do_fetch: bool,
    force: bool = False,
    allow_api_fallback: bool = False,
) -> None:
    if not do_fetch:
        return
    # Import lokal, damit Ingest ohne fetch_sources lauffähig bleibt
    from fetch_sources import fetch_all

    print("=== --fetch: Rohdaten laden ===")
    fetch_all(
        sources=["wcvp", "wcfp"],
        force=force,
        allow_api_fallback=allow_api_fallback,
    )


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    try:
        maybe_fetch(
            do_fetch=args.fetch or args.force_fetch,
            force=args.force_fetch,
            allow_api_fallback=args.allow_api_fallback,
        )
        run(
            fruit_only=not args.all_food_plants,
            limit=args.limit,
            wcvp_dir=args.wcvp_dir,
            wcfp_dir=args.wcfp_dir,
            out_dir=args.out_dir,
        )
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        print(
            "Hinweis: python fetch_sources.py  oder  python ingest_wcfp_wcvp.py --fetch",
            file=sys.stderr,
        )
        return 1
    except ValueError as exc:
        print(str(exc), file=sys.stderr)
        return 2
    except Exception as exc:  # noqa: BLE001 — Fetch-/IO-Fehler klar melden
        if args.fetch or args.force_fetch:
            print(f"Fetch/Ingest fehlgeschlagen: {exc}", file=sys.stderr)
            return 1
        raise
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
