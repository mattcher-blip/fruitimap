-- Fruchtfoto-Pipeline: Quelle, externe ID, Review-Flag, Cover

DO $$
BEGIN
  ALTER TYPE public.media_type ADD VALUE IF NOT EXISTS 'fruit';
EXCEPTION
  WHEN duplicate_object THEN NULL;
END;
$$;

ALTER TABLE public.species_media
  ADD COLUMN IF NOT EXISTS source text,
  ADD COLUMN IF NOT EXISTS external_id text,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS is_cover boolean NOT NULL DEFAULT false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_species_media_source_external
  ON public.species_media (species_id, media_type, source, external_id)
  WHERE source IS NOT NULL AND external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_species_media_cover
  ON public.species_media (species_id)
  WHERE is_cover;

CREATE INDEX IF NOT EXISTS idx_species_media_needs_review
  ON public.species_media (species_id, needs_review);

COMMENT ON COLUMN public.species_media.source IS
  'Maschinenlesbare Quelle, z. B. inaturalist oder wikimedia';
COMMENT ON COLUMN public.species_media.external_id IS
  'ID des Mediums bei der Quelle, z. B. iNaturalist-Foto-ID oder Commons-Page-ID';
COMMENT ON COLUMN public.species_media.needs_review IS
  'true wenn der Beleg noch geprüft werden muss, z. B. Wikimedia-Fallback';
COMMENT ON COLUMN public.species_media.is_cover IS
  'Leitfoto der Art im Frucht-Buch';
