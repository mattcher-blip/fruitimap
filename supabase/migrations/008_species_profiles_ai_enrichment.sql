-- KI-Entwürfe für Fruchtprofile: Bewertungen, Nutzung, Zubereitung, Geschmack.
-- curated_by_team schützt manuell geprüfte Einträge vor Batch-Überschreiben.

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS curated_by_team boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS fresh_rating smallint,
  ADD COLUMN IF NOT EXISTS processed_rating smallint,
  ADD COLUMN IF NOT EXISTS best_use text,
  ADD COLUMN IF NOT EXISTS prep_tip text,
  ADD COLUMN IF NOT EXISTS flavor_notes text,
  ADD COLUMN IF NOT EXISTS needs_review boolean NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS enrichment_source text;

ALTER TABLE public.species_profiles
  DROP CONSTRAINT IF EXISTS species_profiles_fresh_rating_check;
ALTER TABLE public.species_profiles
  ADD CONSTRAINT species_profiles_fresh_rating_check
  CHECK (fresh_rating IS NULL OR (fresh_rating >= 1 AND fresh_rating <= 5));

ALTER TABLE public.species_profiles
  DROP CONSTRAINT IF EXISTS species_profiles_processed_rating_check;
ALTER TABLE public.species_profiles
  ADD CONSTRAINT species_profiles_processed_rating_check
  CHECK (processed_rating IS NULL OR (processed_rating >= 1 AND processed_rating <= 5));

CREATE INDEX IF NOT EXISTS idx_species_profiles_curated_by_team
  ON public.species_profiles (curated_by_team)
  WHERE curated_by_team;

CREATE INDEX IF NOT EXISTS idx_species_profiles_needs_review
  ON public.species_profiles (needs_review)
  WHERE needs_review;

COMMENT ON COLUMN public.species_profiles.curated_by_team IS
  'true = vom Team geprüft; Batch-Enrichment darf den Eintrag nicht überschreiben';
COMMENT ON COLUMN public.species_profiles.fresh_rating IS
  'Frischverzehr 1-5; KI-Entwurf bis zum manuellen Review';
COMMENT ON COLUMN public.species_profiles.processed_rating IS
  'Verarbeitung 1-5; KI-Entwurf bis zum manuellen Review';
COMMENT ON COLUMN public.species_profiles.best_use IS
  'Beste Verwendung auf Deutsch, z. B. Frischverzehr oder Saft';
COMMENT ON COLUMN public.species_profiles.prep_tip IS
  'Kurzer Zubereitungshinweis auf Deutsch';
COMMENT ON COLUMN public.species_profiles.flavor_notes IS
  'Geschmacksnotiz auf Deutsch';
COMMENT ON COLUMN public.species_profiles.needs_review IS
  'true = Entwurf wartet auf manuelles Review';
COMMENT ON COLUMN public.species_profiles.enrichment_source IS
  'Herkunft des letzten Entwurfs, z. B. ai:gpt-4o-mini';
