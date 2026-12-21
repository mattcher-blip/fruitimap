-- Vernacular-Autocomplete: Multi-Match mit Preferred/Exact/pg_trgm-Ranking.

CREATE OR REPLACE FUNCTION public.search_vernacular_autocomplete(
  search_query text,
  result_limit integer DEFAULT 25,
  language_codes text[] DEFAULT NULL
)
RETURNS TABLE (
  species_id uuid,
  scientific_name text,
  genus text,
  matched_vernacular_name text,
  language_code text,
  is_preferred boolean,
  photo_url text,
  exact_match boolean,
  trgm_score real
)
LANGUAGE sql
STABLE
SET search_path TO public, extensions
AS $$
  WITH q AS (
    SELECT nullif(btrim(search_query), '') AS needle
  ),
  scored AS (
    SELECT
      v.species_id,
      s.scientific_name,
      g.scientific_name AS genus,
      v.name AS matched_vernacular_name,
      v.language_code,
      COALESCE(v.is_preferred, false) AS is_preferred,
      (lower(v.name) = lower(q.needle)) AS exact_match,
      similarity(v.name, q.needle)::real AS trgm_score,
      CASE
        WHEN lower(v.name) = lower(q.needle) THEN 0
        WHEN lower(v.name) LIKE lower(q.needle) || '%' THEN 1
        WHEN EXISTS (
          SELECT 1
          FROM unnest(regexp_split_to_array(lower(v.name), '[^[:alnum:]]+')) AS token
          WHERE token = lower(q.needle)
        ) THEN 2
        WHEN v.name ILIKE '%' || q.needle || '%' THEN 3
        ELSE 4
      END AS match_tier
    FROM public.vernacular_names AS v
    CROSS JOIN q
    INNER JOIN public.species AS s
      ON s.id = v.species_id
     AND s.is_accepted = true
    INNER JOIN public.genera AS g
      ON g.id = s.genus_id
    WHERE q.needle IS NOT NULL
      AND char_length(q.needle) >= 2
      AND (
        language_codes IS NULL
        OR cardinality(language_codes) = 0
        OR v.language_code = ANY (language_codes)
      )
      AND (
        lower(v.name) = lower(q.needle)
        OR v.name ILIKE q.needle || '%'
        OR v.name ILIKE '%' || q.needle || '%'
        OR v.name % q.needle
      )
  ),
  best_per_species AS (
    SELECT DISTINCT ON (scored.species_id)
      scored.species_id,
      scored.scientific_name,
      scored.genus,
      scored.matched_vernacular_name,
      scored.language_code,
      scored.is_preferred,
      scored.exact_match,
      scored.trgm_score,
      scored.match_tier,
      (
        SELECT m.url
        FROM public.species_media AS m
        WHERE m.species_id = scored.species_id
          AND m.media_type::text IN ('fruit', 'image', 'illustration')
        ORDER BY
          CASE WHEN COALESCE(m.needs_review, false) THEN 1 ELSE 0 END,
          CASE WHEN COALESCE(m.is_cover, false) OR COALESCE(m.is_primary, false) THEN 0 ELSE 1 END,
          m.sort_order ASC NULLS LAST,
          m.created_at ASC NULLS LAST
        LIMIT 1
      ) AS photo_url
    FROM scored
    ORDER BY
      scored.species_id,
      scored.match_tier ASC,
      CASE WHEN scored.is_preferred THEN 0 ELSE 1 END,
      scored.trgm_score DESC,
      scored.scientific_name ASC,
      scored.matched_vernacular_name ASC
  )
  SELECT
    best_per_species.species_id,
    best_per_species.scientific_name,
    best_per_species.genus,
    best_per_species.matched_vernacular_name,
    best_per_species.language_code,
    best_per_species.is_preferred,
    best_per_species.photo_url,
    best_per_species.exact_match,
    best_per_species.trgm_score
  FROM best_per_species
  ORDER BY
    CASE WHEN best_per_species.exact_match THEN 0 ELSE 1 END,
    best_per_species.match_tier ASC,
    CASE WHEN best_per_species.is_preferred THEN 0 ELSE 1 END,
    best_per_species.trgm_score DESC,
    best_per_species.scientific_name ASC
  LIMIT GREATEST(1, LEAST(COALESCE(result_limit, 25), 100));
$$;

COMMENT ON FUNCTION public.search_vernacular_autocomplete(text, integer, text[]) IS
  'Autocomplete über vernacular_names: alle passenden Arten, Preferred/Exact/pg_trgm-Ranking';

GRANT EXECUTE ON FUNCTION public.search_vernacular_autocomplete(text, integer, text[])
  TO anon, authenticated, service_role;
