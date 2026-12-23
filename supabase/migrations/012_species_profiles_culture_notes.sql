-- Kultur- und Küchenfelder für Fruchtprofile:
-- Pairings, Jahre bis zur ersten Frucht, Bestäubung, Pflege.

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS pairings_notes text,
  ADD COLUMN IF NOT EXISTS years_to_fruit smallint,
  ADD COLUMN IF NOT EXISTS pollination_notes text,
  ADD COLUMN IF NOT EXISTS self_fertile boolean,
  ADD COLUMN IF NOT EXISTS care_notes text;

ALTER TABLE public.species_profiles
  DROP CONSTRAINT IF EXISTS species_profiles_years_to_fruit_check;
ALTER TABLE public.species_profiles
  ADD CONSTRAINT species_profiles_years_to_fruit_check
  CHECK (years_to_fruit IS NULL OR (years_to_fruit >= 0 AND years_to_fruit <= 40));

COMMENT ON COLUMN public.species_profiles.pairings_notes IS
  'Kochecke und Aroma-Pairings auf Deutsch';
COMMENT ON COLUMN public.species_profiles.years_to_fruit IS
  'Typische Jahre bis zur ersten Frucht; NULL wenn unbekannt';
COMMENT ON COLUMN public.species_profiles.pollination_notes IS
  'Bestäubung auf Deutsch';
COMMENT ON COLUMN public.species_profiles.self_fertile IS
  'true/false nur wenn gesichert; sonst NULL';
COMMENT ON COLUMN public.species_profiles.care_notes IS
  'Pflege und Haltung auf Deutsch';
