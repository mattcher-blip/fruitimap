#!/usr/bin/env python3
"""
Fruitimap: Rohdaten vollautomatisch holen.

Lädt WCVP (Kew) und WCFP (Figshare), entpackt und legt die vom Ingest
erwarteten Dateien unter data/raw/wcvp und data/raw/wcfp ab.

Features:
  - Fortschrittsanzeige (tqdm)
  - Retry mit Backoff
  - Überspringen bereits vorhandener Zieldateien (--force zum Neu-Laden)
  - Mirror-/API-Fallbacks (Kew-Archiv, Figshare-API, optional GBIF / iNaturalist)

Beispiele:
  python fetch_sources.py
  python fetch_sources.py --force
  python fetch_sources.py --source wcvp
  python fetch_sources.py --allow-api-fallback
"""

from __future__ import annotations

import argparse
import csv
import json
import shutil
import sys
import time
import zipfile
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Iterable
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

try:
    from tqdm import tqdm
except ImportError:  # pragma: no cover
    tqdm = None  # type: ignore[assignment]

# ---------------------------------------------------------------------------
# Pfade
# ---------------------------------------------------------------------------
ROOT = Path(__file__).resolve().parents[1]
RAW_WCVP = ROOT / "data" / "raw" / "wcvp"
RAW_WCFP = ROOT / "data" / "raw" / "wcfp"
RAW_FALLBACK = ROOT / "data" / "raw" / "fallback"
CACHE_DIR = ROOT / "data" / "raw" / ".cache"

WCVP_NAMES = RAW_WCVP / "wcvp_names.csv"
WCVP_DIST = RAW_WCVP / "wcvp_distribution.csv"
WCFP_XLSX = RAW_WCFP / "WCFP.xlsx"
WCFP_CSV = RAW_WCFP / "WCFP.csv"

USER_AGENT = "FruitimapETL/0.1 (+https://github.com/local/fruitimap; educational)"

# Primär + Mirror-URLs
WCVP_URLS = [
    "https://sftp.kew.org/pub/data-repositories/WCVP/wcvp.zip",
    "https://sftp.kew.org/pub/data-repositories/WCVP/Archive/wcvp_v15.zip",
    "https://sftp.kew.org/pub/data-repositories/WCVP/Archive/wcvp_v14.zip",
]

FIGSHARE_ARTICLE_ID = 31441615
FIGSHARE_API = f"https://api.figshare.com/v2/articles/{FIGSHARE_ARTICLE_ID}"
# Bekannte Direct-URL (Version 3) — API löst aktuellere auf, falls verfügbar
WCFP_FIGSHARE_FALLBACK_URL = "https://ndownloader.figshare.com/files/71003193"

GBIF_SPECIES_SEARCH = "https://api.gbif.org/v1/species/search"
INAT_TAXA_SEARCH = "https://api.inaturalist.org/v1/taxa"


# ---------------------------------------------------------------------------
# Download-Kern
# ---------------------------------------------------------------------------
@dataclass
class DownloadResult:
    path: Path
    url: str
    bytes_written: int
    skipped: bool = False
    source: str = "direct"


def _format_bytes(n: int) -> str:
    units = ["B", "KB", "MB", "GB"]
    x = float(n)
    for u in units:
        if x < 1024 or u == units[-1]:
            return f"{x:.1f} {u}" if u != "B" else f"{int(x)} {u}"
        x /= 1024
    return f"{n} B"


def http_get(
    url: str,
    *,
    timeout: int = 120,
    headers: dict[str, str] | None = None,
) -> bytes:
    req_headers = {"User-Agent": USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)
    req = Request(url, headers=req_headers)
    with urlopen(req, timeout=timeout) as resp:
        return resp.read()


def download_file(
    url: str,
    dest: Path,
    *,
    retries: int = 4,
    timeout: int = 180,
    force: bool = False,
    label: str | None = None,
) -> DownloadResult:
    """Download mit Fortschritt, Retry und optionalem Skip."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    tmp = dest.with_suffix(dest.suffix + ".partial")

    if dest.exists() and dest.stat().st_size > 0 and not force:
        print(f"  skip (vorhanden): {dest.name} ({_format_bytes(dest.stat().st_size)})")
        return DownloadResult(path=dest, url=url, bytes_written=dest.stat().st_size, skipped=True)

    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        try:
            print(f"  download [{attempt}/{retries}]: {label or dest.name}")
            print(f"    ← {url}")
            req = Request(url, headers={"User-Agent": USER_AGENT, "Accept": "*/*"})
            with urlopen(req, timeout=timeout) as resp:
                total = resp.headers.get("Content-Length")
                total_i = int(total) if total and total.isdigit() else None
                chunk_size = 1024 * 256
                written = 0
                if tmp.exists():
                    tmp.unlink()
                with open(tmp, "wb") as out:
                    if tqdm is not None:
                        bar = tqdm(
                            total=total_i,
                            unit="B",
                            unit_scale=True,
                            unit_divisor=1024,
                            desc=dest.name,
                            leave=True,
                        )
                        try:
                            while True:
                                chunk = resp.read(chunk_size)
                                if not chunk:
                                    break
                                out.write(chunk)
                                written += len(chunk)
                                bar.update(len(chunk))
                        finally:
                            bar.close()
                    else:
                        while True:
                            chunk = resp.read(chunk_size)
                            if not chunk:
                                break
                            out.write(chunk)
                            written += len(chunk)
                            if total_i:
                                pct = 100.0 * written / total_i
                                print(f"\r    {pct:5.1f}% ({_format_bytes(written)})", end="", flush=True)
                        if total_i:
                            print()

            tmp.replace(dest)
            print(f"  ok: {dest.name} ({_format_bytes(written)})")
            return DownloadResult(path=dest, url=url, bytes_written=written, skipped=False)
        except (HTTPError, URLError, TimeoutError, OSError) as exc:
            last_err = exc
            wait = min(2 ** attempt, 30)
            print(f"  Fehler: {exc} — Retry in {wait}s …", file=sys.stderr)
            if tmp.exists():
                try:
                    tmp.unlink()
                except OSError:
                    pass
            time.sleep(wait)

    raise RuntimeError(f"Download fehlgeschlagen nach {retries} Versuchen: {url}\nLetzter Fehler: {last_err}")


def download_first_ok(
    urls: Iterable[str],
    dest: Path,
    **kwargs: Any,
) -> DownloadResult:
    errors: list[str] = []
    for url in urls:
        try:
            return download_file(url, dest, **kwargs)
        except Exception as exc:  # noqa: BLE001 — Mirror-Kette
            errors.append(f"{url}: {exc}")
            print(f"  Mirror fehlgeschlagen, nächster Versuch …", file=sys.stderr)
    raise RuntimeError("Keine URL erreichbar:\n  - " + "\n  - ".join(errors))


# ---------------------------------------------------------------------------
# Entpacken / Ablegen
# ---------------------------------------------------------------------------
def extract_named(
    zip_path: Path,
    target_dir: Path,
    wanted: dict[str, str],
    *,
    force: bool = False,
) -> dict[str, Path]:
    """
    Extrahiert Dateien aus ZIP anhand Basename (rekursiv im Archiv suchen).
    wanted: { archiv-basename.lower(): ziel-dateiname }
    """
    target_dir.mkdir(parents=True, exist_ok=True)
    found: dict[str, Path] = {}
    want_keys = {k.lower(): v for k, v in wanted.items()}

    with zipfile.ZipFile(zip_path, "r") as zf:
        members = zf.namelist()
        by_base = {Path(m).name.lower(): m for m in members if not m.endswith("/")}

        for key, out_name in want_keys.items():
            out_path = target_dir / out_name
            if out_path.exists() and out_path.stat().st_size > 0 and not force:
                print(f"  skip extract: {out_name}")
                found[out_name] = out_path
                continue
            member = by_base.get(key)
            if member is None:
                # Soft-Match: Dateiname enthält Key
                for base, full in by_base.items():
                    if key in base:
                        member = full
                        break
            if member is None:
                raise FileNotFoundError(
                    f"{out_name} nicht in {zip_path.name}. Enthalten: "
                    + ", ".join(sorted(by_base)[:20])
                )
            print(f"  extract: {member} → {out_name}")
            with zf.open(member) as src, open(out_path, "wb") as dst:
                shutil.copyfileobj(src, dst)
            found[out_name] = out_path

    return found


def targets_ready(paths: list[Path]) -> bool:
    return all(p.exists() and p.stat().st_size > 0 for p in paths)


# ---------------------------------------------------------------------------
# WCVP
# ---------------------------------------------------------------------------
def fetch_wcvp(*, force: bool = False, retries: int = 4) -> dict[str, Any]:
    RAW_WCVP.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    if not force and targets_ready([WCVP_NAMES, WCVP_DIST]):
        print("WCVP: Zieldateien vorhanden — übersprungen (nutze --force zum Neu-Laden).")
        return {
            "status": "skipped",
            "names": str(WCVP_NAMES),
            "distribution": str(WCVP_DIST),
        }

    zip_dest = CACHE_DIR / "wcvp.zip"
    result = download_first_ok(WCVP_URLS, zip_dest, retries=retries, force=force, label="wcvp.zip")
    extracted = extract_named(
        result.path,
        RAW_WCVP,
        {
            "wcvp_names.csv": "wcvp_names.csv",
            "wcvp_distribution.csv": "wcvp_distribution.csv",
        },
        force=True,  # frisch aus ZIP
    )
    return {
        "status": "ok",
        "url": result.url,
        "zip": str(result.path),
        "names": str(extracted["wcvp_names.csv"]),
        "distribution": str(extracted["wcvp_distribution.csv"]),
        "skipped_download": result.skipped,
    }


# ---------------------------------------------------------------------------
# WCFP (Figshare)
# ---------------------------------------------------------------------------
def resolve_wcfp_download_url() -> list[str]:
    """Figshare-API → aktuelle Datei-URL(s), plus bekannte Fallback-URL."""
    urls: list[str] = []
    try:
        raw = http_get(FIGSHARE_API, timeout=60)
        meta = json.loads(raw.decode("utf-8"))
        for f in meta.get("files") or []:
            name = str(f.get("name") or "").lower()
            dl = f.get("download_url")
            if not dl:
                continue
            if "data-and-code" in name or name.endswith(".zip") or "wcfp" in name:
                urls.append(str(dl))
            elif name.endswith(".xlsx") or name == "wcfp.xlsx":
                urls.append(str(dl))
        # Alle übrigen Dateien als letzte Option
        for f in meta.get("files") or []:
            dl = f.get("download_url")
            if dl and str(dl) not in urls:
                urls.append(str(dl))
        print(f"  Figshare API: {len(urls)} Download-URL(s) (v{meta.get('version')})")
    except Exception as exc:  # noqa: BLE001
        print(f"  Figshare API nicht erreichbar: {exc}", file=sys.stderr)

    if WCFP_FIGSHARE_FALLBACK_URL not in urls:
        urls.append(WCFP_FIGSHARE_FALLBACK_URL)
    return urls


def fetch_wcfp(*, force: bool = False, retries: int = 4) -> dict[str, Any]:
    RAW_WCFP.mkdir(parents=True, exist_ok=True)
    CACHE_DIR.mkdir(parents=True, exist_ok=True)

    if not force and (targets_ready([WCFP_XLSX]) or targets_ready([WCFP_CSV])):
        present = WCFP_XLSX if WCFP_XLSX.exists() else WCFP_CSV
        print(f"WCFP: {present.name} vorhanden — übersprungen (nutze --force zum Neu-Laden).")
        return {"status": "skipped", "path": str(present)}

    urls = resolve_wcfp_download_url()
    # Versuch 1: ZIP (data-and-code.zip)
    zip_dest = CACHE_DIR / "wcfp_data-and-code.zip"
    xlsx_direct = CACHE_DIR / "WCFP.xlsx"
    last_error: Exception | None = None

    for url in urls:
        try:
            lower = url.lower()
            if "xlsx" in lower and "zip" not in lower:
                result = download_file(
                    url, xlsx_direct, retries=retries, force=force, label="WCFP.xlsx"
                )
                shutil.copy2(result.path, WCFP_XLSX)
                return {
                    "status": "ok",
                    "url": result.url,
                    "path": str(WCFP_XLSX),
                    "via": "direct_xlsx",
                }

            result = download_file(
                url, zip_dest, retries=retries, force=force, label="wcfp.zip"
            )
            # Im ZIP nach WCFP.xlsx suchen
            try:
                extracted = extract_named(
                    result.path,
                    RAW_WCFP,
                    {"wcfp.xlsx": "WCFP.xlsx"},
                    force=True,
                )
                return {
                    "status": "ok",
                    "url": result.url,
                    "zip": str(result.path),
                    "path": str(extracted["WCFP.xlsx"]),
                    "via": "figshare_zip",
                }
            except FileNotFoundError:
                # Manchmal liegt CSV statt XLSX
                extracted = extract_named(
                    result.path,
                    RAW_WCFP,
                    {"wcfp.csv": "WCFP.csv"},
                    force=True,
                )
                return {
                    "status": "ok",
                    "url": result.url,
                    "zip": str(result.path),
                    "path": str(extracted["WCFP.csv"]),
                    "via": "figshare_zip_csv",
                }
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            print(f"  WCFP-URL fehlgeschlagen: {exc}", file=sys.stderr)
            continue

    raise RuntimeError(f"WCFP-Download fehlgeschlagen. Letzter Fehler: {last_error}")


# ---------------------------------------------------------------------------
# API-Fallbacks (GBIF / iNaturalist) — Stub-Rohdaten für Smoke-Tests
# ---------------------------------------------------------------------------
def _pipe_csv(path: Path, header: list[str], rows: list[dict[str, Any]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    lines = ["|".join(header)]
    for row in rows:
        lines.append("|".join(str(row.get(h, "") or "") for h in header))
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def fetch_gbif_fallback(*, limit: int = 50) -> dict[str, Any]:
    """GBIF Species API → Fallback-Stichprobe (Plantae / fruit-related)."""
    RAW_FALLBACK.mkdir(parents=True, exist_ok=True)
    params = (
        f"?q=fruit&rank=SPECIES&highertaxon_key=6&limit={limit}&offset=0"
    )
    # kingdom Plantae key is traditionally 6 in GBIF backbone
    url = GBIF_SPECIES_SEARCH + params
    print(f"  GBIF Species API: {url}")
    raw = http_get(url, timeout=90)
    data = json.loads(raw.decode("utf-8"))
    out_json = RAW_FALLBACK / "gbif_species_sample.json"
    out_json.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    rows = []
    for i, sp in enumerate(data.get("results") or []):
        genus = sp.get("genus") or ""
        species = (sp.get("species") or "").replace(f"{genus} ", "").strip() if sp.get("species") else ""
        taxon_name = sp.get("scientificName") or sp.get("canonicalName") or f"{genus} {species}".strip()
        rows.append(
            {
                "plant_name_id": str(sp.get("key") or f"gbif-{i}"),
                "ipni_id": "",
                "taxon_rank": sp.get("rank") or "Species",
                "taxon_status": "Accepted",
                "family": sp.get("family") or "",
                "genus": genus,
                "species": species or taxon_name.split()[-1] if taxon_name else "",
                "taxon_name": taxon_name,
                "primary_author": sp.get("authorship") or "",
                "accepted_plant_name_id": str(sp.get("key") or f"gbif-{i}"),
                "lifeform_description": "",
                "climate_description": "",
            }
        )

    # Minimale WCVP-kompatible Stubs (pipe-delimited)
    names_header = [
        "plant_name_id",
        "ipni_id",
        "taxon_rank",
        "taxon_status",
        "family",
        "genus",
        "species",
        "taxon_name",
        "primary_author",
        "accepted_plant_name_id",
        "lifeform_description",
        "climate_description",
    ]
    _pipe_csv(RAW_FALLBACK / "wcvp_names.gbif_stub.csv", names_header, rows)
    dist_header = [
        "plant_name_id",
        "continent_code_l1",
        "continent",
        "region",
        "area",
        "area_code_l3",
        "introduced",
        "extinct",
        "location_doubtful",
    ]
    dist_rows = [
        {
            "plant_name_id": r["plant_name_id"],
            "continent_code_l1": "1",
            "continent": "Europe",
            "region": "",
            "area": "unknown",
            "area_code_l3": "",
            "introduced": "0",
            "extinct": "0",
            "location_doubtful": "0",
        }
        for r in rows
    ]
    _pipe_csv(RAW_FALLBACK / "wcvp_distribution.gbif_stub.csv", dist_header, dist_rows)

    return {
        "status": "ok",
        "api": "gbif",
        "count": len(rows),
        "json": str(out_json),
        "names_stub": str(RAW_FALLBACK / "wcvp_names.gbif_stub.csv"),
        "dist_stub": str(RAW_FALLBACK / "wcvp_distribution.gbif_stub.csv"),
    }


def fetch_inat_fallback(*, limit: int = 50) -> dict[str, Any]:
    """iNaturalist Taxa API → Fallback-Stichprobe (plants / fruit)."""
    RAW_FALLBACK.mkdir(parents=True, exist_ok=True)
    url = f"{INAT_TAXA_SEARCH}?q=fruit&rank=species&is_active=true&per_page={limit}"
    print(f"  iNaturalist Taxa API: {url}")
    raw = http_get(url, timeout=90)
    data = json.loads(raw.decode("utf-8"))
    out_json = RAW_FALLBACK / "inat_taxa_sample.json"
    out_json.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    # CSV-ähnliche Tabelle für WCFP-Smoke (Excel nicht nötig — Ingest akzeptiert CSV)
    rows: list[dict[str, str]] = []
    for t in data.get("results") or []:
        name = t.get("name") or ""
        preferred = ""
        for n in t.get("preferred_common_names") or []:
            if isinstance(n, dict) and n.get("name"):
                preferred = str(n["name"])
                break
        ancestries = t.get("ancestor_ids") or []
        rows.append(
            {
                "taxon_name_accepted": name,
                "family": "",
                "genus": name.split()[0] if name else "",
                "human_food": "yes",
                "lifeform": "",
                "red_list_category_code": "",
                "IPNIID_accepted": "",
                "references_food": "iNaturalist",
                "notes": preferred,
                "inat_id": str(t.get("id") or ""),
                "ancestry_depth": str(len(ancestries)),
            }
        )

    csv_path = RAW_FALLBACK / "WCFP.inat_stub.csv"
    if rows:
        with open(csv_path, "w", encoding="utf-8", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=list(rows[0].keys()))
            writer.writeheader()
            writer.writerows(rows)

    return {
        "status": "ok",
        "api": "inaturalist",
        "count": len(rows),
        "json": str(out_json),
        "csv_stub": str(csv_path),
    }


def apply_api_fallback_to_raw(
    *,
    force: bool = False,
    for_wcvp: bool = True,
    for_wcfp: bool = True,
) -> dict[str, Any]:
    """
    Kopiert GBIF/iNat-Stubs nach data/raw/wcvp bzw. wcfp, wenn Primärquellen fehlen.
    Markiert mit .fetched_via_api_fallback.
    """
    report: dict[str, Any] = {"applied": []}

    need_wcvp = for_wcvp and (force or not targets_ready([WCVP_NAMES, WCVP_DIST]))
    need_wcfp = for_wcfp and (
        force or not (targets_ready([WCFP_XLSX]) or targets_ready([WCFP_CSV]))
    )

    if need_wcvp:
        gbif = fetch_gbif_fallback()
        shutil.copy2(gbif["names_stub"], WCVP_NAMES)
        shutil.copy2(gbif["dist_stub"], WCVP_DIST)
        (RAW_WCVP / ".fetched_via_api_fallback").write_text(
            "source=gbif_species_api\nwarning=stub_for_smoke_tests_only\n",
            encoding="utf-8",
        )
        report["applied"].append("wcvp_from_gbif")
        report["gbif"] = gbif

    if need_wcfp:
        inat = fetch_inat_fallback()
        stub = Path(inat["csv_stub"])
        if stub.exists():
            shutil.copy2(stub, WCFP_CSV)
            (RAW_WCFP / ".fetched_via_api_fallback").write_text(
                "source=inaturalist_taxa_api\nwarning=stub_for_smoke_tests_only\n",
                encoding="utf-8",
            )
            report["applied"].append("wcfp_from_inat")
            report["inat"] = inat

    return report


# ---------------------------------------------------------------------------
# Orchestrierung
# ---------------------------------------------------------------------------
def fetch_all(
    *,
    sources: list[str] | None = None,
    force: bool = False,
    retries: int = 4,
    allow_api_fallback: bool = False,
) -> dict[str, Any]:
    wanted = sources or ["wcvp", "wcfp"]
    summary: dict[str, Any] = {
        "force": force,
        "allow_api_fallback": allow_api_fallback,
        "results": {},
    }

    if "wcvp" in wanted:
        print("=== WCVP (Kew) ===")
        try:
            summary["results"]["wcvp"] = fetch_wcvp(force=force, retries=retries)
        except Exception as exc:  # noqa: BLE001
            summary["results"]["wcvp"] = {"status": "error", "error": str(exc)}
            print(f"WCVP fehlgeschlagen: {exc}", file=sys.stderr)
            if allow_api_fallback:
                print("→ API-Fallback GBIF …")
                summary["results"]["wcvp_fallback"] = apply_api_fallback_to_raw(
                    force=True, for_wcvp=True, for_wcfp=False
                )
            else:
                raise

    if "wcfp" in wanted:
        print("=== WCFP (Figshare) ===")
        try:
            summary["results"]["wcfp"] = fetch_wcfp(force=force, retries=retries)
        except Exception as exc:  # noqa: BLE001
            summary["results"]["wcfp"] = {"status": "error", "error": str(exc)}
            print(f"WCFP fehlgeschlagen: {exc}", file=sys.stderr)
            if allow_api_fallback:
                print("→ API-Fallback iNaturalist …")
                summary["results"]["wcfp_fallback"] = apply_api_fallback_to_raw(
                    force=True, for_wcvp=False, for_wcfp=True
                )
            else:
                raise

    # Optional: Fallbacks zusätzlich speichern, auch wenn Primär ok war
    if allow_api_fallback and "fallback" in wanted:
        print("=== Extra API-Samples (GBIF / iNaturalist) ===")
        summary["results"]["gbif_sample"] = fetch_gbif_fallback()
        summary["results"]["inat_sample"] = fetch_inat_fallback()

    meta_path = CACHE_DIR / "fetch_summary.json"
    CACHE_DIR.mkdir(parents=True, exist_ok=True)
    meta_path.write_text(json.dumps(summary, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"\nZusammenfassung: {meta_path}")
    return summary


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(
        description="Fruitimap: WCVP/WCFP Rohdaten automatisch laden",
    )
    p.add_argument(
        "--source",
        choices=("wcvp", "wcfp", "all", "fallback"),
        action="append",
        default=None,
        help="Nur bestimmte Quelle(n); mehrfach möglich. Default: wcvp+wcfp",
    )
    p.add_argument(
        "--force",
        action="store_true",
        help="Vorhandene Dateien neu laden und überschreiben",
    )
    p.add_argument(
        "--retries",
        type=int,
        default=4,
        metavar="N",
        help="Download-Wiederholungen pro URL (Default: 4)",
    )
    p.add_argument(
        "--allow-api-fallback",
        action="store_true",
        help="Bei Fehlschlag GBIF/iNaturalist-Stubs nach data/raw schreiben",
    )
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    sources: list[str] | None
    if not args.source or args.source == ["all"]:
        sources = ["wcvp", "wcfp"]
    else:
        sources = []
        for s in args.source:
            if s == "all":
                sources.extend(["wcvp", "wcfp"])
            else:
                sources.append(s)
        # unique preserve order
        seen: set[str] = set()
        sources = [x for x in sources if not (x in seen or seen.add(x))]

    try:
        fetch_all(
            sources=sources,
            force=args.force,
            retries=max(1, args.retries),
            allow_api_fallback=args.allow_api_fallback,
        )
    except Exception as exc:  # noqa: BLE001
        print(str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
