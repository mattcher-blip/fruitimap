# 2-Tier-Konzept für Filterdaten

Der Frucht-Katalog umfasst rund 5.305 Arten. Farbe, Geschmack, USDA-Zonen, Haltbarkeit und Fotos sind derzeit für diese Merkmale weitgehend leer. Filter, die nur befüllte Tags treffen, enden sonst bei 0 Treffern.

## Tier 1 — Top-Arten

Kuratierte Handels- und Kulturfrüchte. Ziel: vollständige Filter-Tags.

- `colors`
- `tastes`
- `usda_hardiness_zones`
- `shelf_life_days_min` / `shelf_life_days_max`

Die Namensliste steht in `src/lib/data-tiers.ts` und in Migration `003`. Eine Top-Art ohne diese Tags bleibt `needs_review`, bis die Werte aus einer Quelle kommen.

## Tier 2 — Katalogarten

Alle übrigen Früchte. Fehlende Tags sind **ungeprüft**, kein negatives Merkmal.

## Filterverhalten

| Modus | Wirkung |
| --- | --- |
| `resilient` (Default) | Treffer mit passendem Tag **plus** Arten ohne diesen Tag, markiert als Review |
| `strict` | Nur Arten mit gesetztem, passendem Tag |

Foto-Filter im resilienten Modus blendet Arten ohne Foto nicht aus, sondern kennzeichnet `Foto fehlt`.

## Review-Flag

`needs_review`, sobald eines der vier Filter-Tags fehlt. Die Oberfläche zeigt zusätzlich `Farbe fehlt` und `Foto fehlt`.

## Nächste Datenarbeit

1. Migration `003` in Supabase anwenden.
2. Tier-1-Tags aus belastbaren Quellen füllen, nicht schätzen.
3. Medien über das Batch-Schema in `etl/MEDIA_BATCH.md` einspielen.
