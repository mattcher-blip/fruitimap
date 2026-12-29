-- Kuratierung: Bild der Art soll nachgearbeitet werden, ohne die Art auszublenden.

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS needs_media_refresh boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_species_profiles_needs_media_refresh
  ON public.species_profiles (needs_media_refresh)
  WHERE needs_media_refresh = true;

COMMENT ON COLUMN public.species_profiles.needs_media_refresh IS
  'Wenn true, ist das Foto zur Nacharbeit markiert. Die Art bleibt im Buchstrom.';
