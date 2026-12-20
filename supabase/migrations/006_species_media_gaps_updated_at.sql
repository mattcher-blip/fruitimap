-- Live-Tabelle species_media_gaps kann ohne updated_at existieren,
-- während der UPDATE-Trigger public.set_updated_at() bereits greift.
-- CREATE TABLE IF NOT EXISTS in 005 ergänzt fehlende Spalten nicht.

ALTER TABLE public.species_media_gaps
  ADD COLUMN IF NOT EXISTS created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.species_media_gaps
  ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE public.species_media_gaps
  ADD COLUMN IF NOT EXISTS notes text;

DROP TRIGGER IF EXISTS trg_species_media_gaps_updated_at ON public.species_media_gaps;
CREATE TRIGGER trg_species_media_gaps_updated_at
  BEFORE UPDATE ON public.species_media_gaps
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

COMMENT ON COLUMN public.species_media_gaps.updated_at IS
  'Zeitstempel der letzten Gap-Aktualisierung; vom Trigger set_updated_at gepflegt';
