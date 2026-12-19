-- 2-Tier-Datenstand und Medien-Provenienz
-- Tier 1: Top-Arten mit Ziel vollständiger Filter-Tags
-- Tier 2: Review-Flag statt leerer Merkmalsfelder als Ausschluss

ALTER TABLE public.species_profiles
  ADD COLUMN IF NOT EXISTS data_tier smallint NOT NULL DEFAULT 2,
  ADD COLUMN IF NOT EXISTS review_status text NOT NULL DEFAULT 'needs_review',
  ADD COLUMN IF NOT EXISTS trait_confidence jsonb NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.species_profiles
  DROP CONSTRAINT IF EXISTS species_profiles_data_tier_check;
ALTER TABLE public.species_profiles
  ADD CONSTRAINT species_profiles_data_tier_check CHECK (data_tier IN (1, 2));

ALTER TABLE public.species_profiles
  DROP CONSTRAINT IF EXISTS species_profiles_review_status_check;
ALTER TABLE public.species_profiles
  ADD CONSTRAINT species_profiles_review_status_check
  CHECK (review_status IN ('reviewed', 'needs_review'));

CREATE INDEX IF NOT EXISTS idx_species_profiles_data_tier
  ON public.species_profiles (data_tier);
CREATE INDEX IF NOT EXISTS idx_species_profiles_review_status
  ON public.species_profiles (review_status);

ALTER TABLE public.species_media
  ADD COLUMN IF NOT EXISTS source_name text,
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS license text,
  ADD COLUMN IF NOT EXISTS license_url text,
  ADD COLUMN IF NOT EXISTS attribution text,
  ADD COLUMN IF NOT EXISTS taxon_id text;

CREATE INDEX IF NOT EXISTS idx_species_media_taxon_id
  ON public.species_media (taxon_id)
  WHERE taxon_id IS NOT NULL;

COMMENT ON COLUMN public.species_profiles.data_tier IS
  '1 = Top-Art mit Ziel vollständiger Filter-Tags; 2 = Katalogart mit Review-Flag';
COMMENT ON COLUMN public.species_profiles.review_status IS
  'reviewed wenn colors, tastes, usda und shelf_life gesetzt sind; sonst needs_review';
COMMENT ON COLUMN public.species_media.source_name IS
  'Herkunftsquelle, z. B. Wikimedia Commons oder iNaturalist';
COMMENT ON COLUMN public.species_media.license IS
  'Lizenzkürzel, z. B. CC-BY-4.0, CC0, PD';
COMMENT ON COLUMN public.species_media.taxon_id IS
  'Externe Taxon-ID der Quelle, z. B. WCVP plant_name_id oder GBIF taxonKey';

UPDATE public.species_profiles AS sp
SET data_tier = 1
FROM public.species AS s
WHERE s.id = sp.species_id
  AND s.scientific_name IN (
    'Actinidia chinensis',
    'Ananas comosus',
    'Annona muricata',
    'Artocarpus altilis',
    'Artocarpus heterophyllus',
    'Averrhoa carambola',
    'Capsicum annuum',
    'Carica papaya',
    'Castanea sativa',
    'Citrullus lanatus',
    'Citrus medica',
    'Citrus reticulata',
    'Citrus × aurantiifolia',
    'Citrus × aurantium',
    'Citrus × limon',
    'Cocos nucifera',
    'Corylus avellana',
    'Cucumis melo',
    'Dimocarpus longan',
    'Diospyros kaki',
    'Ficus carica',
    'Fragaria vesca',
    'Fragaria × ananassa',
    'Garcinia mangostana',
    'Juglans regia',
    'Litchi chinensis',
    'Malus domestica',
    'Mangifera indica',
    'Musa acuminata',
    'Musa × paradisiaca',
    'Nephelium lappaceum',
    'Olea europaea',
    'Passiflora edulis',
    'Persea americana',
    'Phoenix dactylifera',
    'Prunus amygdalus',
    'Prunus armeniaca',
    'Prunus avium',
    'Prunus cerasus',
    'Prunus domestica',
    'Prunus persica',
    'Prunus salicina',
    'Psidium guajava',
    'Punica granatum',
    'Pyrus communis',
    'Pyrus pyrifolia',
    'Ribes nigrum',
    'Ribes rubrum',
    'Ribes uva-crispa',
    'Rubus fruticosus',
    'Rubus idaeus',
    'Solanum lycopersicum',
    'Vaccinium corymbosum',
    'Vaccinium macrocarpon',
    'Vaccinium myrtillus',
    'Vitis vinifera'
  );

UPDATE public.species_profiles
SET
  review_status = CASE
    WHEN cardinality(colors) > 0
     AND cardinality(tastes) > 0
     AND cardinality(usda_hardiness_zones) > 0
     AND (shelf_life_days_min IS NOT NULL OR shelf_life_days_max IS NOT NULL)
    THEN 'reviewed'
    ELSE 'needs_review'
  END,
  trait_confidence = jsonb_build_object(
    'color', CASE WHEN cardinality(colors) > 0 THEN 'present' ELSE 'missing' END,
    'taste', CASE WHEN cardinality(tastes) > 0 THEN 'present' ELSE 'missing' END,
    'usda', CASE WHEN cardinality(usda_hardiness_zones) > 0 THEN 'present' ELSE 'missing' END,
    'shelf_life', CASE
      WHEN shelf_life_days_min IS NOT NULL OR shelf_life_days_max IS NOT NULL
      THEN 'present' ELSE 'missing' END
  );
