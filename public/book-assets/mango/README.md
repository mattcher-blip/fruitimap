# Mango-Buchassets

Lege die Slot-Dateien in diesem Ordner ab. Der Export und die Vorschau lesen zuerst diese lokalen Pfade unter `/book-assets/mango/`.

Erwartete Dateinamen:

- `hero_fruit.webp`
- `cross_section.webp`
- `seed.webp`
- `culinary_raw.webp`
- `culinary_prep.webp`
- `culinary_dish.webp`
- `origin_map.svg`
- `cultivar_<slug>.webp` — zum Beispiel `cultivar_alphonso.webp`, `cultivar_dasheri.webp`, `cultivar_keitt.webp`

Solange eine Datei fehlt, bleibt der Slot `pending_asset` und die Vorschau zeigt einen neutralen Rahmen. Jeder Slot verwendet nur seine eigene Datei.
