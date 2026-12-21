-- Promote-Lauf: übernommene und verdrängte Frucht-Kandidaten behalten.

ALTER TABLE public.species_media_audit
  DROP CONSTRAINT IF EXISTS species_media_audit_status_check;

ALTER TABLE public.species_media_audit
  ADD CONSTRAINT species_media_audit_status_check CHECK (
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
  );

COMMENT ON COLUMN public.species_media_audit.status IS
  'ok / needs_replacement für bestehende Medien; candidate* für Ersatzkandidaten; promoted / superseded nach Übernahme';
