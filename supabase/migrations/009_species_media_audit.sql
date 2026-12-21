-- Vision-Audit bestehender Fruchtfotos und Kandidaten-Queue für Ersatzbilder.
-- Vorhandene species_media-Einträge werden nicht gelöscht.

CREATE TABLE IF NOT EXISTS public.species_media_audit (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  media_id uuid REFERENCES public.species_media (id) ON DELETE SET NULL,
  image_url text NOT NULL,
  category text,
  fruit_score smallint,
  is_herbarium_or_specimen boolean,
  status text NOT NULL DEFAULT 'unchecked',
  checked_at timestamptz,
  error_message text,
  model text,
  raw_result jsonb,
  candidate_source text,
  candidate_external_id text,
  candidate_source_url text,
  candidate_license text,
  candidate_license_url text,
  candidate_attribution text,
  candidate_caption text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT species_media_audit_status_check CHECK (
    status IN (
      'unchecked',
      'ok',
      'needs_replacement',
      'candidate',
      'candidate_ok',
      'candidate_rejected',
      'promoted',
      'superseded',
      'error'
    )
  ),
  CONSTRAINT species_media_audit_category_check CHECK (
    category IS NULL OR category IN (
      'fruit_close_up',
      'fruit_on_tree',
      'cut_fruit',
      'flower',
      'foliage_branch',
      'bark_trunk',
      'herbarium_sheet',
      'habitat_landscape',
      'other'
    )
  ),
  CONSTRAINT species_media_audit_score_check CHECK (
    fruit_score IS NULL OR (fruit_score >= 0 AND fruit_score <= 100)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_species_media_audit_media
  ON public.species_media_audit (media_id)
  WHERE media_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_species_media_audit_candidate
  ON public.species_media_audit (species_id, candidate_source, candidate_external_id)
  WHERE candidate_source IS NOT NULL AND candidate_external_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_species_media_audit_status
  ON public.species_media_audit (status, checked_at DESC);

CREATE INDEX IF NOT EXISTS idx_species_media_audit_species
  ON public.species_media_audit (species_id, status);

DROP TRIGGER IF EXISTS trg_species_media_audit_updated_at ON public.species_media_audit;
CREATE TRIGGER trg_species_media_audit_updated_at
  BEFORE UPDATE ON public.species_media_audit
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.species_media_audit ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.species_media_audit IS
  'Vision-Prüfung von Fruchtfotos und Warteschlange neuer Kandidaten';
COMMENT ON COLUMN public.species_media_audit.status IS
  'ok / needs_replacement für bestehende Medien; candidate* für Ersatzkandidaten';
COMMENT ON COLUMN public.species_media_audit.fruit_score IS
  '0-100; unter 60 oder herbarium_sheet gilt als needs_replacement';
