-- Fruitimap initial schema
-- Taxonomie, Regionen, Profile/Filter, Medien, Beobachtungen, Wunschliste

--------------------------------------------------------------------------------
-- Extensions (Supabase: Schema extensions)
--------------------------------------------------------------------------------
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA extensions;

SET search_path TO public, extensions;

--------------------------------------------------------------------------------
-- Enums
--------------------------------------------------------------------------------
CREATE TYPE public.region_type AS ENUM (
  'continent',
  'country',
  'area'
);

CREATE TYPE public.species_region_relation AS ENUM (
  'native',
  'introduced',
  'cultivated',
  'where_found',
  'distribution'
);

CREATE TYPE public.growth_form AS ENUM (
  'tree',
  'shrub',
  'climber',
  'creeper'
);

CREATE TYPE public.rarity_level AS ENUM (
  'rare',
  'uncommon',
  'common',
  'abundant'
);

CREATE TYPE public.media_type AS ENUM (
  'image',
  'illustration',
  'map',
  'video',
  'other'
);

CREATE TYPE public.observation_visibility AS ENUM (
  'private',
  'public'
);

--------------------------------------------------------------------------------
-- Helpers
--------------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $fn$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$fn$;

CREATE OR REPLACE FUNCTION public.empty_smallint_array()
RETURNS smallint ARRAY
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CAST('{}' AS smallint ARRAY);
$fn$;

CREATE OR REPLACE FUNCTION public.empty_text_array()
RETURNS text ARRAY
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CAST('{}' AS text ARRAY);
$fn$;

CREATE OR REPLACE FUNCTION public.empty_uuid_array()
RETURNS uuid ARRAY
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CAST('{}' AS uuid ARRAY);
$fn$;

CREATE OR REPLACE FUNCTION public.empty_growth_form_array()
RETURNS public.growth_form ARRAY
LANGUAGE sql
IMMUTABLE
AS $fn$
  SELECT CAST('{}' AS public.growth_form ARRAY);
$fn$;

--------------------------------------------------------------------------------
-- Taxonomie
--------------------------------------------------------------------------------
CREATE TABLE public.families (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  scientific_name text NOT NULL,
  name_de text,
  name_en text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT families_scientific_name_key UNIQUE (scientific_name)
);

CREATE TABLE public.genera (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  family_id uuid NOT NULL REFERENCES public.families (id) ON DELETE RESTRICT,
  scientific_name text NOT NULL,
  name_de text,
  name_en text,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT genera_scientific_name_key UNIQUE (scientific_name),
  CONSTRAINT genera_family_scientific_name_key UNIQUE (family_id, scientific_name)
);

CREATE TABLE public.species (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  genus_id uuid NOT NULL REFERENCES public.genera (id) ON DELETE RESTRICT,
  scientific_name text NOT NULL,
  authorship text,
  rank text NOT NULL DEFAULT 'species',
  is_accepted boolean NOT NULL DEFAULT true,
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT species_scientific_name_key UNIQUE (scientific_name),
  CONSTRAINT species_rank_check CHECK (rank IN ('species', 'subspecies', 'variety', 'form', 'cultivar'))
);

CREATE TABLE public.taxonomic_synonyms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  synonym_name text NOT NULL,
  authorship text,
  synonym_type text NOT NULL DEFAULT 'homotypic',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT taxonomic_synonyms_type_check CHECK (synonym_type IN ('homotypic', 'heterotypic', 'orthographic', 'other')),
  CONSTRAINT taxonomic_synonyms_species_name_key UNIQUE (species_id, synonym_name)
);

CREATE TABLE public.vernacular_names (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  name text NOT NULL,
  language_code text NOT NULL DEFAULT 'de',
  is_preferred boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT vernacular_names_species_lang_name_key UNIQUE (species_id, language_code, name)
);

--------------------------------------------------------------------------------
-- Regionen
--------------------------------------------------------------------------------
CREATE TABLE public.regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES public.regions (id) ON DELETE SET NULL,
  region_type public.region_type NOT NULL,
  name text NOT NULL,
  name_de text,
  name_en text,
  iso_code text,
  geom geography(MultiPolygon, 4326),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT regions_iso_code_key UNIQUE (iso_code),
  CONSTRAINT regions_type_name_key UNIQUE (region_type, name),
  CONSTRAINT regions_iso_for_country_check CHECK ((region_type = 'country' AND iso_code IS NOT NULL) OR (region_type <> 'country'))
);

CREATE TABLE public.species_regions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  region_id uuid NOT NULL REFERENCES public.regions (id) ON DELETE CASCADE,
  relation public.species_region_relation NOT NULL DEFAULT 'distribution',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT species_regions_unique UNIQUE (species_id, region_id, relation)
);

--------------------------------------------------------------------------------
-- Art-Profile
--------------------------------------------------------------------------------
CREATE TABLE public.species_profiles (
  species_id uuid PRIMARY KEY REFERENCES public.species (id) ON DELETE CASCADE,
  where_to_find text,
  distribution text,
  usda_hardiness_zones smallint ARRAY NOT NULL DEFAULT public.empty_smallint_array(),
  growth_forms public.growth_form ARRAY NOT NULL DEFAULT public.empty_growth_form_array(),
  colors text ARRAY NOT NULL DEFAULT public.empty_text_array(),
  size_label text,
  fruit_size_cm_min numeric(8, 2),
  fruit_size_cm_max numeric(8, 2),
  plant_height_m_min numeric(8, 2),
  plant_height_m_max numeric(8, 2),
  tastes text ARRAY NOT NULL DEFAULT public.empty_text_array(),
  uses text ARRAY NOT NULL DEFAULT public.empty_text_array(),
  used_parts text ARRAY NOT NULL DEFAULT public.empty_text_array(),
  shelf_life_days_min integer,
  shelf_life_days_max integer,
  storage_notes text,
  seed_count_min integer,
  seed_count_max integer,
  seed_count_notes text,
  rarity public.rarity_level,
  unique_feature text,
  related_species_ids uuid ARRAY NOT NULL DEFAULT public.empty_uuid_array(),
  search_document text NOT NULL DEFAULT '',
  search_vector tsvector NOT NULL DEFAULT to_tsvector('german', ''),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT species_profiles_fruit_size_check CHECK (
    fruit_size_cm_min IS NULL OR fruit_size_cm_max IS NULL OR fruit_size_cm_min <= fruit_size_cm_max
  ),
  CONSTRAINT species_profiles_plant_height_check CHECK (
    plant_height_m_min IS NULL OR plant_height_m_max IS NULL OR plant_height_m_min <= plant_height_m_max
  ),
  CONSTRAINT species_profiles_shelf_life_check CHECK (
    shelf_life_days_min IS NULL OR shelf_life_days_max IS NULL OR shelf_life_days_min <= shelf_life_days_max
  ),
  CONSTRAINT species_profiles_seed_count_check CHECK (
    seed_count_min IS NULL OR seed_count_max IS NULL OR seed_count_min <= seed_count_max
  )
);

-- USDA-Zonen und related_species_ids (kein Subquery in CHECK-Constraints)
CREATE OR REPLACE FUNCTION public.validate_species_profiles()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public
AS $fn$
DECLARE
  zone_val smallint;
  missing uuid;
BEGIN
  IF NEW.usda_hardiness_zones IS NOT NULL THEN
    FOREACH zone_val IN ARRAY NEW.usda_hardiness_zones
    LOOP
      IF zone_val < 1 OR zone_val > 13 THEN
        RAISE EXCEPTION 'usda_hardiness_zones values must be between 1 and 13 (got %)', zone_val;
      END IF;
    END LOOP;
  END IF;

  IF NEW.related_species_ids IS NOT NULL
     AND cardinality(NEW.related_species_ids) > 0 THEN
    IF NEW.species_id = ANY (NEW.related_species_ids) THEN
      RAISE EXCEPTION 'related_species_ids may not include the species itself';
    END IF;

    SELECT r INTO missing
    FROM unnest(NEW.related_species_ids) AS r
    WHERE NOT EXISTS (SELECT 1 FROM public.species s WHERE s.id = r)
    LIMIT 1;

    IF missing IS NOT NULL THEN
      RAISE EXCEPTION 'related_species_ids contains unknown species_id: %', missing;
    END IF;
  END IF;

  RETURN NEW;
END;
$fn$;

CREATE TRIGGER trg_species_profiles_validate
  BEFORE INSERT OR UPDATE ON public.species_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.validate_species_profiles();

CREATE OR REPLACE FUNCTION public.set_species_profile_search_fields()
RETURNS trigger
LANGUAGE plpgsql
SET search_path TO public, extensions
AS $fn$
DECLARE
  doc text;
BEGIN
  doc := trim(both FROM concat_ws(
    ' ',
    NEW.where_to_find,
    NEW.distribution,
    NEW.size_label,
    NEW.storage_notes,
    NEW.seed_count_notes,
    NEW.unique_feature,
    array_to_string(COALESCE(NEW.colors, public.empty_text_array()), ' '),
    array_to_string(COALESCE(NEW.tastes, public.empty_text_array()), ' '),
    array_to_string(COALESCE(NEW.uses, public.empty_text_array()), ' '),
    array_to_string(COALESCE(NEW.used_parts, public.empty_text_array()), ' ')
  ));

  NEW.search_document := COALESCE(doc, '');
  NEW.search_vector := to_tsvector('german', COALESCE(doc, ''));
  RETURN NEW;
END;
$fn$;

CREATE TRIGGER trg_species_profiles_search_fields
  BEFORE INSERT OR UPDATE ON public.species_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_species_profile_search_fields();

--------------------------------------------------------------------------------
-- Medien
--------------------------------------------------------------------------------
CREATE TABLE public.species_media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  media_type public.media_type NOT NULL DEFAULT 'image',
  url text NOT NULL,
  storage_path text,
  caption text,
  alt_text text,
  sort_order integer NOT NULL DEFAULT 0,
  is_primary boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

--------------------------------------------------------------------------------
-- Nutzerdaten
--------------------------------------------------------------------------------
CREATE TABLE public.user_observations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  observed_at timestamptz NOT NULL DEFAULT now(),
  notes text,
  location geography(Point, 4326),
  location_label text,
  visibility public.observation_visibility NOT NULL DEFAULT 'private',
  media_urls text ARRAY NOT NULL DEFAULT public.empty_text_array(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE public.wishlist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  species_id uuid NOT NULL REFERENCES public.species (id) ON DELETE CASCADE,
  notes text,
  priority smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT wishlist_items_user_species_key UNIQUE (user_id, species_id)
);

--------------------------------------------------------------------------------
-- updated_at Triggers
--------------------------------------------------------------------------------
CREATE TRIGGER trg_families_updated_at
  BEFORE UPDATE ON public.families
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_genera_updated_at
  BEFORE UPDATE ON public.genera
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_species_updated_at
  BEFORE UPDATE ON public.species
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_regions_updated_at
  BEFORE UPDATE ON public.regions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_species_profiles_updated_at
  BEFORE UPDATE ON public.species_profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_species_media_updated_at
  BEFORE UPDATE ON public.species_media
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_user_observations_updated_at
  BEFORE UPDATE ON public.user_observations
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE TRIGGER trg_wishlist_items_updated_at
  BEFORE UPDATE ON public.wishlist_items
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

--------------------------------------------------------------------------------
-- Indizes
--------------------------------------------------------------------------------
CREATE INDEX idx_genera_family_id ON public.genera (family_id);
CREATE INDEX idx_species_genus_id ON public.species (genus_id);
CREATE INDEX idx_species_is_accepted ON public.species (is_accepted) WHERE is_accepted;
CREATE INDEX idx_taxonomic_synonyms_species_id ON public.taxonomic_synonyms (species_id);
CREATE INDEX idx_vernacular_names_species_id ON public.vernacular_names (species_id);
CREATE INDEX idx_vernacular_names_language ON public.vernacular_names (language_code);
CREATE INDEX idx_regions_parent_id ON public.regions (parent_id);
CREATE INDEX idx_regions_type ON public.regions (region_type);
CREATE INDEX idx_species_regions_species_id ON public.species_regions (species_id);
CREATE INDEX idx_species_regions_region_id ON public.species_regions (region_id);
CREATE INDEX idx_species_regions_relation ON public.species_regions (relation);
CREATE INDEX idx_species_regions_species_relation ON public.species_regions (species_id, relation);
CREATE INDEX idx_regions_geom_gist ON public.regions USING gist (geom);
CREATE INDEX idx_species_profiles_rarity ON public.species_profiles (rarity);
CREATE INDEX idx_species_profiles_growth_forms ON public.species_profiles USING gin (growth_forms);
CREATE INDEX idx_species_profiles_usda_zones ON public.species_profiles USING gin (usda_hardiness_zones);
CREATE INDEX idx_species_profiles_colors ON public.species_profiles USING gin (colors);
CREATE INDEX idx_species_profiles_tastes ON public.species_profiles USING gin (tastes);
CREATE INDEX idx_species_profiles_uses ON public.species_profiles USING gin (uses);
CREATE INDEX idx_species_profiles_used_parts ON public.species_profiles USING gin (used_parts);
CREATE INDEX idx_species_profiles_related_species ON public.species_profiles USING gin (related_species_ids);
CREATE INDEX idx_species_profiles_fruit_size ON public.species_profiles (fruit_size_cm_min, fruit_size_cm_max);
CREATE INDEX idx_species_profiles_shelf_life ON public.species_profiles (shelf_life_days_min, shelf_life_days_max);
CREATE INDEX idx_species_profiles_seed_count ON public.species_profiles (seed_count_min, seed_count_max);
CREATE INDEX idx_species_media_species_id ON public.species_media (species_id);
CREATE INDEX idx_species_media_primary ON public.species_media (species_id) WHERE is_primary;
CREATE INDEX idx_user_observations_user_id ON public.user_observations (user_id);
CREATE INDEX idx_user_observations_species_id ON public.user_observations (species_id);
CREATE INDEX idx_user_observations_observed_at ON public.user_observations (observed_at DESC);
CREATE INDEX idx_user_observations_location_gist ON public.user_observations USING gist (location);
CREATE INDEX idx_wishlist_items_user_id ON public.wishlist_items (user_id);
CREATE INDEX idx_wishlist_items_species_id ON public.wishlist_items (species_id);
CREATE INDEX idx_families_scientific_name_trgm ON public.families USING gin (scientific_name gin_trgm_ops);
CREATE INDEX idx_genera_scientific_name_trgm ON public.genera USING gin (scientific_name gin_trgm_ops);
CREATE INDEX idx_species_scientific_name_trgm ON public.species USING gin (scientific_name gin_trgm_ops);
CREATE INDEX idx_taxonomic_synonyms_name_trgm ON public.taxonomic_synonyms USING gin (synonym_name gin_trgm_ops);
CREATE INDEX idx_vernacular_names_name_trgm ON public.vernacular_names USING gin (name gin_trgm_ops);
CREATE INDEX idx_regions_name_trgm ON public.regions USING gin (name gin_trgm_ops);
CREATE INDEX idx_species_profiles_unique_feature_trgm ON public.species_profiles USING gin (unique_feature gin_trgm_ops) WHERE unique_feature IS NOT NULL;
CREATE INDEX idx_species_profiles_where_to_find_trgm ON public.species_profiles USING gin (where_to_find gin_trgm_ops) WHERE where_to_find IS NOT NULL;
CREATE INDEX idx_species_profiles_distribution_trgm ON public.species_profiles USING gin (distribution gin_trgm_ops) WHERE distribution IS NOT NULL;
CREATE INDEX idx_species_profiles_search_document_trgm ON public.species_profiles USING gin (search_document gin_trgm_ops);
CREATE INDEX idx_species_profiles_search_vector_gin ON public.species_profiles USING gin (search_vector);

--------------------------------------------------------------------------------
-- Materialized View
--------------------------------------------------------------------------------
CREATE MATERIALIZED VIEW public.mv_species_counts AS
SELECT 'family'::text AS facet, f.id::text AS facet_id, f.scientific_name AS facet_label, count(DISTINCT s.id)::bigint AS species_count
FROM public.families f
JOIN public.genera g ON g.family_id = f.id
JOIN public.species s ON s.genus_id = g.id AND s.is_accepted
GROUP BY f.id, f.scientific_name
UNION ALL
SELECT 'genus'::text, g.id::text, g.scientific_name, count(DISTINCT s.id)::bigint
FROM public.genera g
JOIN public.species s ON s.genus_id = g.id AND s.is_accepted
GROUP BY g.id, g.scientific_name
UNION ALL
SELECT 'continent'::text, r.id::text, coalesce(r.name_de, r.name), count(DISTINCT sr.species_id)::bigint
FROM public.regions r
JOIN public.species_regions sr ON sr.region_id = r.id
JOIN public.species s ON s.id = sr.species_id AND s.is_accepted
WHERE r.region_type = 'continent'
GROUP BY r.id, r.name_de, r.name
UNION ALL
SELECT 'country'::text, r.id::text, coalesce(r.name_de, r.name), count(DISTINCT sr.species_id)::bigint
FROM public.regions r
JOIN public.species_regions sr ON sr.region_id = r.id
JOIN public.species s ON s.id = sr.species_id AND s.is_accepted
WHERE r.region_type = 'country'
GROUP BY r.id, r.name_de, r.name
UNION ALL
SELECT 'growth_form'::text, gf.gf_value::text, gf.gf_value::text, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.growth_forms) AS gf(gf_value)
GROUP BY gf.gf_value
UNION ALL
SELECT 'rarity'::text, sp.rarity::text, sp.rarity::text, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
WHERE sp.rarity IS NOT NULL
GROUP BY sp.rarity
UNION ALL
SELECT 'taste'::text, t.taste_value, t.taste_value, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.tastes) AS t(taste_value)
GROUP BY t.taste_value
UNION ALL
SELECT 'color'::text, c.color_value, c.color_value, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.colors) AS c(color_value)
GROUP BY c.color_value
UNION ALL
SELECT 'use'::text, u.use_value, u.use_value, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.uses) AS u(use_value)
GROUP BY u.use_value
UNION ALL
SELECT 'used_part'::text, p.part_value, p.part_value, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.used_parts) AS p(part_value)
GROUP BY p.part_value
UNION ALL
SELECT 'usda_zone'::text, z.zone_value::text, z.zone_value::text, count(*)::bigint
FROM public.species_profiles sp
JOIN public.species s ON s.id = sp.species_id AND s.is_accepted
CROSS JOIN LATERAL unnest(sp.usda_hardiness_zones) AS z(zone_value)
GROUP BY z.zone_value;

CREATE UNIQUE INDEX idx_mv_species_counts_facet ON public.mv_species_counts (facet, facet_id);

CREATE OR REPLACE FUNCTION public.refresh_mv_species_counts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO public
AS $fn$
BEGIN
  REFRESH MATERIALIZED VIEW CONCURRENTLY public.mv_species_counts;
END;
$fn$;

--------------------------------------------------------------------------------
-- Row Level Security
--------------------------------------------------------------------------------
ALTER TABLE public.families ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.genera ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.species ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.taxonomic_synonyms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vernacular_names ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.species_regions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.species_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.species_media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlist_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY families_select_all ON public.families FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY genera_select_all ON public.genera FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY species_select_all ON public.species FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY taxonomic_synonyms_select_all ON public.taxonomic_synonyms FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY vernacular_names_select_all ON public.vernacular_names FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY regions_select_all ON public.regions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY species_regions_select_all ON public.species_regions FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY species_profiles_select_all ON public.species_profiles FOR SELECT TO anon, authenticated USING (true);
CREATE POLICY species_media_select_all ON public.species_media FOR SELECT TO anon, authenticated USING (true);

CREATE POLICY user_observations_select ON public.user_observations FOR SELECT TO anon, authenticated
  USING (visibility = 'public' OR auth.uid() = user_id);
CREATE POLICY user_observations_insert_own ON public.user_observations FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_observations_update_own ON public.user_observations FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY user_observations_delete_own ON public.user_observations FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY wishlist_items_select_own ON public.wishlist_items FOR SELECT TO authenticated
  USING (auth.uid() = user_id);
CREATE POLICY wishlist_items_insert_own ON public.wishlist_items FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);
CREATE POLICY wishlist_items_update_own ON public.wishlist_items FOR UPDATE TO authenticated
  USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY wishlist_items_delete_own ON public.wishlist_items FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

--------------------------------------------------------------------------------
-- Grants
--------------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO anon, authenticated;
GRANT SELECT ON public.families, public.genera, public.species, public.taxonomic_synonyms, public.vernacular_names, public.regions, public.species_regions, public.species_profiles, public.species_media, public.mv_species_counts TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_observations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wishlist_items TO authenticated;
GRANT SELECT ON public.user_observations TO anon;
GRANT EXECUTE ON FUNCTION public.refresh_mv_species_counts() TO authenticated;