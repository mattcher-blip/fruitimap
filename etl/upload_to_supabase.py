#!/usr/bin/env python3
"""
Fruitimap ETL → Supabase Loader

Liest Staging-CSVs aus etl/output und upsertet idempotent in die Tabellen aus
supabase/migrations/001_fruitimap_schema.sql.

Reihenfolge (FK-sicher):
  families → genera → species → taxonomic_synonyms
  → regions → species_regions → species_profiles

Umgebungsvariablen (.env im Repo-Root oder etl/):
  SUPABASE_URL                 (Fallback: NEXT_PUBLIC_SUPABASE_URL)
  SUPABASE_SERVICE_ROLE_KEY

Beispiele:
  python upload_to_supabase.py --dry-run
  python upload_to_supabase.py
  python upload_to_supabase.py --only families,genera,species
  python upload_to_supabase.py --limit 50
"""

from __future__ import annotations

import argparse
import ast
import json
import os
import re
import sys
from pathlib import Path
from typing import Any, Iterable

import pandas as pd
from dotenv import load_dotenv

# ---------------------------------------------------------------------------
# Pfade
# ---------------------------------------------------------------------------
ETL_DIR = Path(__file__).resolve().parent
ROOT = ETL_DIR.parent
OUT_DIR = ETL_DIR / "output"

GROWTH_FORMS = {"tree", "shrub", "climber", "creeper"}
RARITY = {"rare", "uncommon", "common", "abundant"}
RELATIONS = {"native", "introduced", "cultivated", "where_found", "distribution"}
RANKS = {"species", "subspecies", "variety", "form", "cultivar"}

# PostgREST-Batchgröße
DEFAULT_BATCH = 200


# ---------------------------------------------------------------------------
# Env / Client
# ---------------------------------------------------------------------------
def load_env() -> None:
    # Repo-Root zuerst, dann etl/
    load_dotenv(ROOT / ".env")
    load_dotenv(ETL_DIR / ".env")


def get_supabase_config() -> tuple[str, str]:
    url = (
        os.getenv("SUPABASE_URL")
        or os.getenv("NEXT_PUBLIC_SUPABASE_URL")
        or ""
    ).strip()
    key = (os.getenv("SUPABASE_SERVICE_ROLE_KEY") or "").strip()
    if not url:
        raise SystemExit(
            "SUPABASE_URL (oder NEXT_PUBLIC_SUPABASE_URL) fehlt in der Umgebung / .env"
        )
    if not key:
        raise SystemExit("SUPABASE_SERVICE_ROLE_KEY fehlt in der Umgebung / .env")
    return url, key


def make_client():
    from supabase import create_client

    url, key = get_supabase_config()
    return create_client(url, key)


# ---------------------------------------------------------------------------
# CSV / Parsing-Helfer
# ---------------------------------------------------------------------------
def nullify(value: Any) -> Any:
    if value is None:
        return None
    if isinstance(value, float) and pd.isna(value):
        return None
    s = str(value).strip()
    if s == "" or s.lower() in {"nan", "none", "null"}:
        return None
    return s


def parse_list(value: Any) -> list[Any]:
    """Parst CSV-Zellen wie \"['tree']\" / \"[]\" / JSON."""
    raw = nullify(value)
    if raw is None:
        return []
    if isinstance(value, list):
        return value
    text = str(raw).strip()
    if not text:
        return []
    try:
        parsed = ast.literal_eval(text)
        if isinstance(parsed, list):
            return parsed
        if parsed is None:
            return []
        return [parsed]
    except (SyntaxError, ValueError):
        pass
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return parsed
    except json.JSONDecodeError:
        pass
    # Kommagetrennt
    return [p.strip() for p in text.split(",") if p.strip()]


def parse_int_list(value: Any) -> list[int]:
    out: list[int] = []
    for item in parse_list(value):
        try:
            n = int(float(str(item)))
            out.append(n)
        except (TypeError, ValueError):
            continue
    return out


def parse_optional_number(value: Any) -> float | int | None:
    s = nullify(value)
    if s is None:
        return None
    try:
        if re.fullmatch(r"-?\d+", s):
            return int(s)
        return float(s)
    except ValueError:
        return None


def normalize_rank(value: Any) -> str:
    s = (nullify(value) or "species").lower()
    if s not in RANKS:
        # WCVP liefert oft "Species" / Infraspezifika — Fallback
        if "subsp" in s:
            return "subspecies"
        if "var" in s:
            return "variety"
        if "f." in s or s == "form":
            return "form"
        if "cultivar" in s or s.startswith("cv"):
            return "cultivar"
        return "species"
    return s


def normalize_relation(value: Any) -> str:
    s = (nullify(value) or "distribution").lower()
    return s if s in RELATIONS else "distribution"


def normalize_continent_name(value: Any) -> str | None:
    s = nullify(value)
    if not s:
        return None
    # "ASIA-TROPICAL" → "Asia-Tropical"
    parts = s.replace("_", "-").split("-")
    return "-".join(p[:1].upper() + p[1:].lower() if p else "" for p in parts)


def chunked(rows: list[dict[str, Any]], size: int) -> Iterable[list[dict[str, Any]]]:
    for i in range(0, len(rows), size):
        yield rows[i : i + size]


# ---------------------------------------------------------------------------
# Upsert-Kern
# ---------------------------------------------------------------------------
def upsert_batches(
    client: Any | None,
    table: str,
    rows: list[dict[str, Any]],
    *,
    on_conflict: str,
    dry_run: bool,
    batch_size: int,
    label: str | None = None,
) -> list[dict[str, Any]]:
    tag = label or table
    if not rows:
        print(f"  {tag}: 0 Zeilen — skip")
        return []

    print(f"  {tag}: {len(rows)} Zeilen -> upsert on_conflict={on_conflict}")
    if dry_run:
        sample = rows[:2]
        print(f"    [dry-run] Beispiel: {json.dumps(sample, ensure_ascii=False)[:500]}")
        return rows

    assert client is not None
    returned: list[dict[str, Any]] = []
    for batch in chunked(rows, batch_size):
        resp = (
            client.table(table)
            .upsert(batch, on_conflict=on_conflict)
            .execute()
        )
        data = resp.data or []
        returned.extend(data)
    print(f"    ok ({len(returned)} zurückgegeben)")
    return returned


def fetch_id_map(
    client: Any,
    table: str,
    name_field: str,
    names: Iterable[str],
) -> dict[str, str]:
    """Lädt id-Map für vorhandene Namen (nach Upsert)."""
    unique = sorted({n for n in names if n})
    mapping: dict[str, str] = {}
    for batch in chunked([{"n": n} for n in unique], 200):
        vals = [b["n"] for b in batch]
        resp = (
            client.table(table)
            .select(f"id,{name_field}")
            .in_(name_field, vals)
            .execute()
        )
        for row in resp.data or []:
            mapping[str(row[name_field])] = str(row["id"])
    return mapping


def fetch_region_map(client: Any) -> dict[tuple[str, str], str]:
    resp = client.table("regions").select("id,region_type,name").execute()
    out: dict[tuple[str, str], str] = {}
    for row in resp.data or []:
        out[(str(row["region_type"]), str(row["name"]))] = str(row["id"])
    return out


# ---------------------------------------------------------------------------
# Staging → Payload
# ---------------------------------------------------------------------------
def prepare_families(df: pd.DataFrame) -> list[dict[str, Any]]:
    rows = []
    for _, r in df.iterrows():
        name = nullify(r.get("scientific_name"))
        if not name:
            continue
        rows.append(
            {
                "scientific_name": name,
                "name_de": nullify(r.get("name_de")),
                "name_en": nullify(r.get("name_en")),
            }
        )
    # unique by scientific_name
    by_name = {row["scientific_name"]: row for row in rows}
    return list(by_name.values())


def prepare_genera(
    df: pd.DataFrame,
    family_ids: dict[str, str],
    *,
    dry_run: bool,
) -> list[dict[str, Any]]:
    rows = []
    skipped = 0
    for _, r in df.iterrows():
        name = nullify(r.get("scientific_name"))
        fam = nullify(r.get("family_scientific_name"))
        if not name or not fam:
            skipped += 1
            continue
        family_id = family_ids.get(fam)
        if not family_id:
            if dry_run:
                family_id = f"dry-family:{fam}"
            else:
                skipped += 1
                continue
        rows.append(
            {
                "family_id": family_id,
                "scientific_name": name,
                "name_de": nullify(r.get("name_de")),
                "name_en": nullify(r.get("name_en")),
            }
        )
    by_name = {row["scientific_name"]: row for row in rows}
    if skipped:
        print(f"    genera: {skipped} Zeilen ohne family_id übersprungen")
    return list(by_name.values())


def prepare_species(
    df: pd.DataFrame,
    genus_ids: dict[str, str],
    *,
    dry_run: bool,
) -> tuple[list[dict[str, Any]], dict[str, str]]:
    """
    Returns:
      rows for upsert,
      wcvp_plant_name_id → scientific_name (für spätere Joins)
    """
    rows = []
    wcvp_to_name: dict[str, str] = {}
    skipped = 0
    for _, r in df.iterrows():
        sci = nullify(r.get("scientific_name"))
        genus = nullify(r.get("genus_scientific_name"))
        wcvp = nullify(r.get("wcvp_plant_name_id"))
        if not sci or not genus:
            skipped += 1
            continue
        if wcvp:
            wcvp_to_name[wcvp] = sci
        genus_id = genus_ids.get(genus)
        if not genus_id:
            if dry_run:
                genus_id = f"dry-genus:{genus}"
            else:
                skipped += 1
                continue
        accepted = nullify(r.get("is_accepted"))
        is_accepted = True
        if accepted is not None:
            is_accepted = accepted.lower() in {"1", "true", "yes", "t"}
        rows.append(
            {
                "genus_id": genus_id,
                "scientific_name": sci,
                "authorship": nullify(r.get("authorship")),
                "rank": normalize_rank(r.get("rank")),
                "is_accepted": is_accepted,
            }
        )
    by_name = {row["scientific_name"]: row for row in rows}
    if skipped:
        print(f"    species: {skipped} Zeilen ohne genus_id übersprungen")
    return list(by_name.values()), wcvp_to_name


def prepare_synonyms(
    df: pd.DataFrame,
    wcvp_to_name: dict[str, str],
    species_ids: dict[str, str],
    *,
    dry_run: bool,
) -> list[dict[str, Any]]:
    rows = []
    skipped = 0
    for _, r in df.iterrows():
        syn = nullify(r.get("synonym_name"))
        accepted_id = nullify(r.get("accepted_plant_name_id"))
        if not syn or not accepted_id:
            skipped += 1
            continue
        sci = wcvp_to_name.get(accepted_id)
        if not sci:
            skipped += 1
            continue
        species_id = species_ids.get(sci)
        if not species_id:
            if dry_run:
                species_id = f"dry-species:{sci}"
            else:
                skipped += 1
                continue
        syn_type = (nullify(r.get("synonym_type")) or "heterotypic").lower()
        if syn_type not in {"homotypic", "heterotypic", "orthographic", "other"}:
            syn_type = "other"
        rows.append(
            {
                "species_id": species_id,
                "synonym_name": syn,
                "authorship": nullify(r.get("authorship")),
                "synonym_type": syn_type,
            }
        )
    # unique (species_id, synonym_name)
    keyed = {(row["species_id"], row["synonym_name"]): row for row in rows}
    if skipped:
        print(f"    synonyms: {skipped} ohne Species-Match übersprungen")
    return list(keyed.values())


def prepare_regions_and_links(
    df: pd.DataFrame,
    wcvp_to_name: dict[str, str],
    species_ids: dict[str, str],
    *,
    dry_run: bool,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Baut regions-Payloads und vorläufige species_regions (region Key als Tuple).
    species_regions werden nach Region-Upsert mit region_id aufgelöst.
    """
    region_rows: dict[tuple[str, str], dict[str, Any]] = {}
    link_specs: list[dict[str, Any]] = []
    skipped = 0

    for _, r in df.iterrows():
        wcvp = nullify(r.get("wcvp_plant_name_id"))
        sci = wcvp_to_name.get(wcvp) if wcvp else None
        if not sci:
            skipped += 1
            continue
        species_id = species_ids.get(sci)
        if not species_id:
            if dry_run:
                species_id = f"dry-species:{sci}"
            else:
                skipped += 1
                continue

        relation = normalize_relation(r.get("relation"))
        notes = nullify(r.get("notes"))
        continent = normalize_continent_name(r.get("continent"))
        area = nullify(r.get("area"))
        iso = nullify(r.get("area_code_l3"))
        region_mid = nullify(r.get("region"))

        # Kontinent
        if continent:
            key = ("continent", continent)
            region_rows.setdefault(
                key,
                {
                    "region_type": "continent",
                    "name": continent,
                    "name_en": continent,
                    "iso_code": None,
                },
            )
            link_specs.append(
                {
                    "species_id": species_id,
                    "region_key": key,
                    "relation": relation,
                    "notes": notes,
                }
            )

        # Land / Area (TDWG L3)
        if area:
            if iso:
                key = ("country", area)
                region_rows[key] = {
                    "region_type": "country",
                    "name": area,
                    "name_en": area,
                    "iso_code": iso.upper()[:12],
                }
            else:
                key = ("area", area)
                region_rows.setdefault(
                    key,
                    {
                        "region_type": "area",
                        "name": area,
                        "name_en": area,
                        "iso_code": None,
                    },
                )
            link_specs.append(
                {
                    "species_id": species_id,
                    "region_key": key,
                    "relation": relation,
                    "notes": notes,
                }
            )
        elif region_mid:
            key = ("area", region_mid)
            region_rows.setdefault(
                key,
                {
                    "region_type": "area",
                    "name": region_mid,
                    "name_en": region_mid,
                    "iso_code": None,
                },
            )
            link_specs.append(
                {
                    "species_id": species_id,
                    "region_key": key,
                    "relation": relation,
                    "notes": notes,
                }
            )

    if skipped:
        print(f"    species_regions staging: {skipped} ohne Species-Match übersprungen")
    return list(region_rows.values()), link_specs


def resolve_species_region_rows(
    link_specs: list[dict[str, Any]],
    region_ids: dict[tuple[str, str], str],
    *,
    dry_run: bool,
) -> list[dict[str, Any]]:
    rows = []
    skipped = 0
    for spec in link_specs:
        key = spec["region_key"]
        region_id = region_ids.get(key)
        if not region_id:
            if dry_run:
                region_id = f"dry-region:{key[0]}:{key[1]}"
            else:
                skipped += 1
                continue
        rows.append(
            {
                "species_id": spec["species_id"],
                "region_id": region_id,
                "relation": spec["relation"],
                "notes": spec["notes"],
            }
        )
    keyed = {
        (r["species_id"], r["region_id"], r["relation"]): r for r in rows
    }
    if skipped:
        print(f"    species_regions: {skipped} ohne region_id übersprungen")
    return list(keyed.values())


def prepare_profiles(
    df: pd.DataFrame,
    species_ids: dict[str, str],
    *,
    dry_run: bool,
) -> list[dict[str, Any]]:
    rows = []
    skipped = 0
    for _, r in df.iterrows():
        sci = nullify(r.get("scientific_name"))
        if not sci:
            skipped += 1
            continue
        species_id = species_ids.get(sci)
        if not species_id:
            if dry_run:
                species_id = f"dry-species:{sci}"
            else:
                skipped += 1
                continue

        growth = [
            g for g in (str(x).lower() for x in parse_list(r.get("growth_forms"))) if g in GROWTH_FORMS
        ]
        zones = [z for z in parse_int_list(r.get("usda_hardiness_zones")) if 1 <= z <= 13]
        colors = [str(x) for x in parse_list(r.get("colors")) if str(x).strip()]
        tastes = [str(x) for x in parse_list(r.get("tastes")) if str(x).strip()]
        uses_raw = [str(x).strip() for x in parse_list(r.get("uses")) if str(x).strip()]
        # reine Ziffern aus WCFP-Flags rausfiltern
        uses = [u for u in uses_raw if not u.isdigit()]
        used_parts = [str(x) for x in parse_list(r.get("used_parts")) if str(x).strip()]

        rarity = nullify(r.get("rarity"))
        if rarity and rarity.lower() in RARITY:
            rarity_val: str | None = rarity.lower()
        else:
            rarity_val = None

        rows.append(
            {
                "species_id": species_id,
                "where_to_find": nullify(r.get("where_to_find")),
                "distribution": nullify(r.get("distribution")),
                "usda_hardiness_zones": zones,
                "growth_forms": growth,
                "colors": colors,
                "size_label": nullify(r.get("size_label")),
                "fruit_size_cm_min": parse_optional_number(r.get("fruit_size_cm_min")),
                "fruit_size_cm_max": parse_optional_number(r.get("fruit_size_cm_max")),
                "plant_height_m_min": parse_optional_number(r.get("plant_height_m_min")),
                "plant_height_m_max": parse_optional_number(r.get("plant_height_m_max")),
                "tastes": tastes,
                "uses": uses,
                "used_parts": used_parts,
                "shelf_life_days_min": parse_optional_number(r.get("shelf_life_days_min")),
                "shelf_life_days_max": parse_optional_number(r.get("shelf_life_days_max")),
                "storage_notes": nullify(r.get("storage_notes")),
                "seed_count_min": parse_optional_number(r.get("seed_count_min")),
                "seed_count_max": parse_optional_number(r.get("seed_count_max")),
                "seed_count_notes": nullify(r.get("seed_count_notes")),
                "rarity": rarity_val,
                "unique_feature": nullify(r.get("unique_feature")),
                "related_species_ids": [],  # UUIDs erst nach voller Species-Map
            }
        )
    by_id = {row["species_id"]: row for row in rows}
    if skipped:
        print(f"    profiles: {skipped} ohne Species-Match übersprungen")
    return list(by_id.values())


# ---------------------------------------------------------------------------
# Pipeline
# ---------------------------------------------------------------------------
ALL_STEPS = [
    "families",
    "genera",
    "species",
    "taxonomic_synonyms",
    "regions",
    "species_regions",
    "species_profiles",
]


def run_upload(
    *,
    dry_run: bool = False,
    only: list[str] | None = None,
    limit: int | None = None,
    batch_size: int = DEFAULT_BATCH,
    out_dir: Path | None = None,
) -> dict[str, Any]:
    staging = (out_dir or OUT_DIR).expanduser().resolve()
    if not staging.exists():
        raise FileNotFoundError(f"Output-Ordner fehlt: {staging}")

    steps = only or list(ALL_STEPS)
    unknown = [s for s in steps if s not in ALL_STEPS]
    if unknown:
        raise ValueError(f"Unbekannte Schritte: {unknown}. Erlaubt: {ALL_STEPS}")

    print(f"Staging: {staging}")
    print(f"Modus: {'DRY-RUN' if dry_run else 'UPLOAD'}")
    print(f"Schritte: {', '.join(steps)}")

    client = None if dry_run else make_client()

    def load(name: str) -> pd.DataFrame:
        path = staging / name
        if not path.exists():
            raise FileNotFoundError(f"Staging-Datei fehlt: {path}")
        return pd.read_csv(path, dtype=str, keep_default_na=False)

    families_df = load("families.csv")
    genera_df = load("genera.csv")
    species_df = load("species.csv")
    synonyms_df = load("taxonomic_synonyms.csv")
    regions_df = load("species_regions.csv")
    profiles_df = load("species_profiles.csv")

    if limit is not None:
        # Limit greift primär auf Species-Menge (Smoke)
        species_df = species_df.head(limit)
        keep_wcvp = set(
            nullify(x) for x in species_df["wcvp_plant_name_id"].tolist() if nullify(x)
        )
        keep_names = set(
            nullify(x) for x in species_df["scientific_name"].tolist() if nullify(x)
        )
        keep_genera = set(
            nullify(x) for x in species_df["genus_scientific_name"].tolist() if nullify(x)
        )
        genera_df = genera_df[
            genera_df["scientific_name"].map(nullify).isin(keep_genera)
        ]
        keep_families = set(
            nullify(x) for x in genera_df["family_scientific_name"].tolist() if nullify(x)
        )
        families_df = families_df[
            families_df["scientific_name"].map(nullify).isin(keep_families)
        ]
        synonyms_df = synonyms_df[
            synonyms_df["accepted_plant_name_id"].map(nullify).isin(keep_wcvp)
        ]
        regions_df = regions_df[
            regions_df["wcvp_plant_name_id"].map(nullify).isin(keep_wcvp)
        ]
        profiles_df = profiles_df[
            profiles_df["scientific_name"].map(nullify).isin(keep_names)
        ]
        print(f"--limit={limit}: families={len(families_df)} genera={len(genera_df)} "
              f"species={len(species_df)} synonyms={len(synonyms_df)} "
              f"regions={len(regions_df)} profiles={len(profiles_df)}")

    summary: dict[str, Any] = {"dry_run": dry_run, "counts": {}}

    # --- families ---
    family_ids: dict[str, str] = {}
    if "families" in steps or any(
        s in steps for s in ("genera", "species", "taxonomic_synonyms", "regions", "species_regions", "species_profiles")
    ):
        fam_rows = prepare_families(families_df)
        if "families" in steps:
            upsert_batches(
                client, "families", fam_rows,
                on_conflict="scientific_name", dry_run=dry_run, batch_size=batch_size,
            )
            summary["counts"]["families"] = len(fam_rows)
        if dry_run:
            family_ids = {r["scientific_name"]: f"dry-family:{r['scientific_name']}" for r in fam_rows}
        else:
            family_ids = fetch_id_map(
                client, "families", "scientific_name",
                [r["scientific_name"] for r in fam_rows],
            )

    # --- genera ---
    genus_ids: dict[str, str] = {}
    if "genera" in steps or any(
        s in steps for s in ("species", "taxonomic_synonyms", "regions", "species_regions", "species_profiles")
    ):
        gen_rows = prepare_genera(genera_df, family_ids, dry_run=dry_run)
        if "genera" in steps:
            upsert_batches(
                client, "genera", gen_rows,
                on_conflict="scientific_name", dry_run=dry_run, batch_size=batch_size,
            )
            summary["counts"]["genera"] = len(gen_rows)
        if dry_run:
            genus_ids = {r["scientific_name"]: f"dry-genus:{r['scientific_name']}" for r in gen_rows}
        else:
            genus_ids = fetch_id_map(
                client, "genera", "scientific_name",
                [r["scientific_name"] for r in gen_rows],
            )

    # --- species ---
    species_ids: dict[str, str] = {}
    wcvp_to_name: dict[str, str] = {}
    if "species" in steps or any(
        s in steps for s in ("taxonomic_synonyms", "regions", "species_regions", "species_profiles")
    ):
        sp_rows, wcvp_to_name = prepare_species(species_df, genus_ids, dry_run=dry_run)
        if "species" in steps:
            upsert_batches(
                client, "species", sp_rows,
                on_conflict="scientific_name", dry_run=dry_run, batch_size=batch_size,
            )
            summary["counts"]["species"] = len(sp_rows)
        if dry_run:
            species_ids = {
                r["scientific_name"]: f"dry-species:{r['scientific_name']}" for r in sp_rows
            }
        else:
            species_ids = fetch_id_map(
                client, "species", "scientific_name",
                [r["scientific_name"] for r in sp_rows],
            )

    # --- synonyms ---
    if "taxonomic_synonyms" in steps:
        syn_rows = prepare_synonyms(
            synonyms_df, wcvp_to_name, species_ids, dry_run=dry_run
        )
        upsert_batches(
            client, "taxonomic_synonyms", syn_rows,
            on_conflict="species_id,synonym_name", dry_run=dry_run, batch_size=batch_size,
        )
        summary["counts"]["taxonomic_synonyms"] = len(syn_rows)

    # --- regions + species_regions ---
    region_ids: dict[tuple[str, str], str] = {}
    link_specs: list[dict[str, Any]] = []
    if "regions" in steps or "species_regions" in steps:
        region_rows, link_specs = prepare_regions_and_links(
            regions_df, wcvp_to_name, species_ids, dry_run=dry_run
        )
        if "regions" in steps:
            upsert_batches(
                client, "regions", region_rows,
                on_conflict="region_type,name", dry_run=dry_run, batch_size=batch_size,
            )
            summary["counts"]["regions"] = len(region_rows)
        if dry_run:
            region_ids = {
                (r["region_type"], r["name"]): f"dry-region:{r['region_type']}:{r['name']}"
                for r in region_rows
            }
        else:
            # Vollständige Map (inkl. bereits vorhandener Regionen)
            region_ids = fetch_region_map(client)

    if "species_regions" in steps:
        if not link_specs:
            _, link_specs = prepare_regions_and_links(
                regions_df, wcvp_to_name, species_ids, dry_run=dry_run
            )
            if not region_ids:
                if dry_run:
                    # keys aus Specs
                    region_ids = {
                        spec["region_key"]: f"dry-region:{spec['region_key'][0]}:{spec['region_key'][1]}"
                        for spec in link_specs
                    }
                else:
                    region_ids = fetch_region_map(client)
        sr_rows = resolve_species_region_rows(link_specs, region_ids, dry_run=dry_run)
        upsert_batches(
            client, "species_regions", sr_rows,
            on_conflict="species_id,region_id,relation",
            dry_run=dry_run,
            batch_size=batch_size,
        )
        summary["counts"]["species_regions"] = len(sr_rows)

    # --- profiles ---
    if "species_profiles" in steps:
        prof_rows = prepare_profiles(profiles_df, species_ids, dry_run=dry_run)
        upsert_batches(
            client, "species_profiles", prof_rows,
            on_conflict="species_id", dry_run=dry_run, batch_size=batch_size,
        )
        summary["counts"]["species_profiles"] = len(prof_rows)

    summary["staging"] = str(staging)
    summary_path = staging / "upload_summary.json"
    summary_path.write_text(
        json.dumps(summary, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    print(f"Summary: {summary_path}")
    return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Fruitimap: Staging-CSVs idempotent nach Supabase upserten",
    )
    p.add_argument(
        "--dry-run",
        action="store_true",
        help="Nur parsen/mappen und zählen — kein Schreibzugriff auf Supabase",
    )
    p.add_argument(
        "--only",
        type=str,
        default=None,
        help=f"Kommagetrennte Teilmenge der Schritte: {','.join(ALL_STEPS)}",
    )
    p.add_argument(
        "--limit",
        type=int,
        default=None,
        metavar="N",
        help="Nur die ersten N Species (und abhängige Zeilen) laden — Smoke-Test",
    )
    p.add_argument(
        "--batch-size",
        type=int,
        default=DEFAULT_BATCH,
        help=f"Upsert-Batchgröße (Default: {DEFAULT_BATCH})",
    )
    p.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help=f"Staging-Ordner (Default: {OUT_DIR})",
    )
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    load_env()
    args = parse_args(argv)

    only = None
    if args.only:
        only = [s.strip() for s in args.only.split(",") if s.strip()]

    if args.limit is not None and args.limit < 1:
        print("--limit muss >= 1 sein", file=sys.stderr)
        return 2

    try:
        run_upload(
            dry_run=args.dry_run,
            only=only,
            limit=args.limit,
            batch_size=max(1, args.batch_size),
            out_dir=args.out_dir,
        )
    except FileNotFoundError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    except Exception as exc:  # noqa: BLE001
        print(f"Upload fehlgeschlagen: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
