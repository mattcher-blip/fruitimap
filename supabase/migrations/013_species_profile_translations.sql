-- Übersetzungen der deutschen Master-Texte aus species_profiles.
-- Eine Zeile je Art und Zielsprache; Deutsch bleibt auf species_profiles.

CREATE TABLE IF NOT EXISTS public.species_profile_translations (
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  locale text NOT NULL,
  best_use text,
  prep_tip text,
  flavor_notes text,
  pairings_notes text,
  pollination_notes text,
  care_notes text,
  source_hash text NOT NULL,
  translation_source text,
  needs_review boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (species_id, locale),
  CONSTRAINT species_profile_translations_locale_check
    CHECK (locale IN ('en', 'es', 'pt', 'fr', 'it', 'ja'))
);

CREATE INDEX IF NOT EXISTS idx_species_profile_translations_locale
  ON public.species_profile_translations (locale);

DROP TRIGGER IF EXISTS trg_species_profile_translations_updated_at
  ON public.species_profile_translations;
CREATE TRIGGER trg_species_profile_translations_updated_at
  BEFORE UPDATE ON public.species_profile_translations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.species_profile_translations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS species_profile_translations_select_all
  ON public.species_profile_translations;
CREATE POLICY species_profile_translations_select_all
  ON public.species_profile_translations
  FOR SELECT
  TO anon, authenticated
  USING (true);

GRANT SELECT ON public.species_profile_translations TO anon, authenticated;

COMMENT ON TABLE public.species_profile_translations IS
  'Übersetzungen der deutschen Fruchtprofil-Texte; source_hash prüft den Master-Stand';
COMMENT ON COLUMN public.species_profile_translations.source_hash IS
  'SHA-256 der deutschen Master-Felder; Abweichung bedeutet veraltete Übersetzung';
COMMENT ON COLUMN public.species_profile_translations.translation_source IS
  'Herkunft der Übersetzung, z. B. ai:openai:gpt-4o:en';
