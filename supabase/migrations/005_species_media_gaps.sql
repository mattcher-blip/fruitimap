-- Gap-Tracking für Arten ohne freies Fruchtfoto

CREATE TABLE IF NOT EXISTS public.species_media_gaps (
  species_id uuid PRIMARY KEY REFERENCES public.species (id) ON DELETE CASCADE,
  scientific_name text NOT NULL,
  status text NOT NULL DEFAULT 'missing',
  checked_sources text[] NOT NULL DEFAULT ARRAY['inaturalist', 'wikimedia']::text[],
  last_checked_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT species_media_gaps_status_check
    CHECK (status IN ('missing', 'resolved'))
);

CREATE INDEX IF NOT EXISTS idx_species_media_gaps_status
  ON public.species_media_gaps (status, last_checked_at DESC);

DROP TRIGGER IF EXISTS trg_species_media_gaps_updated_at ON public.species_media_gaps;
CREATE TRIGGER trg_species_media_gaps_updated_at
  BEFORE UPDATE ON public.species_media_gaps
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.species_media_gaps ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.species_media_gaps IS
  'Arten ohne freies Fruchtfoto nach iNaturalist- und Wikimedia-Prüfung';
COMMENT ON COLUMN public.species_media_gaps.status IS
  'missing = weiterhin ohne Foto; resolved = inzwischen mit Medium';
