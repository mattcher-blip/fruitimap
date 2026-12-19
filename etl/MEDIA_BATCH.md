# Batch-Schema für Frucht-Medien

Staging-Datei für den späteren Medien-Import nach `species_media`.
Jede Zeile ist **ein** Bild oder eine Illustration zu **einer** Art.

## Datei

```text
etl/input/species_media_batch.csv
```

UTF-8, Kopfzeile Pflicht, Komma als Trenner. Beispiel: `etl/media_batch.example.csv`.

## Spalten

| Spalte | Pflicht | Ziel | Bedeutung |
| --- | --- | --- | --- |
| `scientific_name` | ja* | Join auf `species.scientific_name` | Akzeptierter Name, inkl. Hybridzeichen `×` |
| `taxon_id` | ja* | `species_media.taxon_id` | Externe Taxon-ID der Quelle |
| `taxon_id_system` | ja | Staging | `wcvp_plant_name_id`, `gbif_taxon_key`, `ipni_id` oder `fruitimap_species_id` |
| `media_type` | ja | `species_media.media_type` | `image` oder `illustration` |
| `url` | ja | `species_media.url` | Öffentliche `https://`-URL oder App-Pfad `/…` |
| `storage_path` | nein | `species_media.storage_path` | Pfad im Object Storage, falls die Datei gespiegelt wird |
| `source_name` | ja | `species_media.source_name` | Quelle, z. B. `Wikimedia Commons` |
| `source_url` | ja | `species_media.source_url` | Seite der Datei bei der Quelle |
| `license` | ja | `species_media.license` | Kürzel: `CC0`, `CC-BY-4.0`, `CC-BY-SA-4.0`, `PD` |
| `license_url` | ja | `species_media.license_url` | Lizenztext-URL |
| `attribution` | ja | `species_media.attribution` | Namensnennung laut Lizenz |
| `caption` | nein | `species_media.caption` | Bildunterschrift |
| `alt_text` | nein | `species_media.alt_text` | Alternativtext |
| `is_primary` | nein | `species_media.is_primary` | `true` für das Leitbild der Art |
| `sort_order` | nein | `species_media.sort_order` | Ganzzahl, Default `0` |

\* Mindestens eines von `scientific_name` oder `taxon_id` muss die Art eindeutig treffen. Beides ist der belastbare Fall: Name plus externe ID.

## Taxon-ID

Zulässige Systeme:

- `wcvp_plant_name_id` — Backbone aus dem ETL (`wcvp_plant_name_id`)
- `gbif_taxon_key` — GBIF `taxonKey`
- `ipni_id` — IPNI
- `fruitimap_species_id` — UUID aus `species.id`, erst nach dem Supabase-Load

Der Importer löst in dieser Reihenfolge auf: `fruitimap_species_id` → `wcvp_plant_name_id` → `scientific_name`. Unklare Treffer landen in einer Review-Datei, nicht still im Katalog.

## Lizenzregeln

- Nur Dateien mit dokumentierter Lizenz und Namensnennung importieren.
- `CC-BY-*` und `CC-BY-SA-*` brauchen `attribution`.
- `CC0` und `PD` trotzdem mit `source_url` ablegen.
- Keine Hotlinks ohne Quellen- und Lizenzfelder.

## Prüfung vor dem Upsert

1. `url` ist `https://` oder beginnt mit `/`.
2. `media_type` ist `image` oder `illustration`.
3. Pro Art höchstens ein `is_primary = true`.
4. `scientific_name` existiert in `species` oder `taxon_id` löst eindeutig auf.
5. Dublette `(species_id, url)` wird übersprungen.

Migration der Zielspalten: `supabase/migrations/003_data_tiers_media_provenance.sql`.
