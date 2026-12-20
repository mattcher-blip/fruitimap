-- Maschinenlesbarer Quelltyp für Medien-Review, z. B. Wikimedia-Fallback

ALTER TABLE public.species_media
  ADD COLUMN IF NOT EXISTS source_type text;

UPDATE public.species_media
SET source_type = source
WHERE source_type IS NULL
  AND source IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_species_media_source_type
  ON public.species_media (source_type)
  WHERE source_type IS NOT NULL;

COMMENT ON COLUMN public.species_media.source_type IS
  'Maschinenlesbare Quelle, z. B. inaturalist, gbif oder wikimedia';
