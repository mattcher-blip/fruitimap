-- Strukturierte DK-Steckbriefe und verknüpfte Buch-/Thumbnail-Medien.

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS fruit_summary text,
  ADD COLUMN IF NOT EXISTS usage_and_warnings text,
  ADD COLUMN IF NOT EXISTS harvest_path text,
  ADD COLUMN IF NOT EXISTS care_and_habitat text,
  ADD COLUMN IF NOT EXISTS accordion_meta jsonb;

ALTER TABLE public.species_profile_translations
  ADD COLUMN IF NOT EXISTS fruit_summary text,
  ADD COLUMN IF NOT EXISTS usage_and_warnings text,
  ADD COLUMN IF NOT EXISTS harvest_path text,
  ADD COLUMN IF NOT EXISTS care_and_habitat text,
  ADD COLUMN IF NOT EXISTS accordion_meta jsonb;

ALTER TABLE public.fruitimap_book_curation
  ADD COLUMN IF NOT EXISTS plate_media_id uuid REFERENCES public.species_media (id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS plate_url text,
  ADD COLUMN IF NOT EXISTS plate_license text,
  ADD COLUMN IF NOT EXISTS plate_attribution text;

COMMENT ON COLUMN public.species_profiles.fruit_summary IS
  'DK-Abschnitt Frucht: Schale, Fruchtfleisch, Kerne, Größe';
COMMENT ON COLUMN public.species_profiles.usage_and_warnings IS
  'DK-Abschnitt Verwendung: frisch, Saft, Marmelade, Kochen, Hinweise';
COMMENT ON COLUMN public.species_profiles.harvest_path IS
  'DK-Abschnitt Ernteweg: Jahre bis zur Frucht, Bestäubung, Selbstfruchtbarkeit';
COMMENT ON COLUMN public.species_profiles.care_and_habitat IS
  'DK-Abschnitt Pflege: Wuchsform, Topf, USDA, Licht, Boden, Wasser';
COMMENT ON COLUMN public.species_profiles.accordion_meta IS
  'DK-Akkordeon: Synonyme, Quellen, Taxonomie';

COMMENT ON COLUMN public.fruitimap_book_curation.plate_media_id IS
  'Verknüpfte species_media.id für 3:4-Thumbnail und Buchseite';
COMMENT ON COLUMN public.fruitimap_book_curation.plate_url IS
  'Bild-URL des verknüpften Fruchtfotos';
COMMENT ON COLUMN public.fruitimap_book_curation.plate_license IS
  'Lizenz des verknüpften Fruchtfotos';
COMMENT ON COLUMN public.fruitimap_book_curation.plate_attribution IS
  'Attribution des verknüpften Fruchtfotos';

GRANT SELECT ON public.fruitimap_book_curation TO anon, authenticated;

DROP POLICY IF EXISTS fruitimap_book_curation_select_all
  ON public.fruitimap_book_curation;
CREATE POLICY fruitimap_book_curation_select_all
  ON public.fruitimap_book_curation
  FOR SELECT
  TO anon, authenticated
  USING (true);
