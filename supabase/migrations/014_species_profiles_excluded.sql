-- Kuratierung: markierte Nicht-Fruchtpflanzen aus dem Buchstrom nehmen.

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS excluded boolean NOT NULL DEFAULT false;

CREATE INDEX IF NOT EXISTS idx_species_profiles_excluded
  ON public.species_profiles (excluded)
  WHERE excluded = true;

COMMENT ON COLUMN public.species_profiles.excluded IS
  'Wenn true, blendet der optionale Buchfilter die Art aus und die Seitenzahl rückt nach.';
