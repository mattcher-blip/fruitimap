-- Fruitimap: Notizblock + erweiterte Wunschliste
-- Baut auf 001_fruitimap_schema.sql auf (RLS analog zu wishlist_items)

--------------------------------------------------------------------------------
-- Notiz-Kategorien (Geschmack/Verkostung, Kultivierung/Aussaat, Beobachtungen)
--------------------------------------------------------------------------------
CREATE TYPE public.note_category AS ENUM (
  'tasting',
  'cultivation',
  'observation',
  'other'
);

CREATE TABLE public.user_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
  species_id uuid REFERENCES public.species (id) ON DELETE SET NULL,
  category public.note_category NOT NULL DEFAULT 'observation',
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_user_notes_user_id ON public.user_notes (user_id);
CREATE INDEX idx_user_notes_species_id ON public.user_notes (species_id);
CREATE INDEX idx_user_notes_category ON public.user_notes (category);
CREATE INDEX idx_user_notes_updated_at ON public.user_notes (updated_at DESC);

CREATE TRIGGER trg_user_notes_updated_at
  BEFORE UPDATE ON public.user_notes
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.user_notes ENABLE ROW LEVEL SECURITY;

CREATE POLICY user_notes_select_own
  ON public.user_notes FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY user_notes_insert_own
  ON public.user_notes FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY user_notes_update_own
  ON public.user_notes FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY user_notes_delete_own
  ON public.user_notes FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_notes TO authenticated;

--------------------------------------------------------------------------------
-- Wunschliste: Wunschtyp + Status (Frucht / Samen / Jungpflanze)
--------------------------------------------------------------------------------
CREATE TYPE public.wishlist_wish_type AS ENUM (
  'fruit',
  'seed',
  'sapling'
);

CREATE TYPE public.wishlist_status AS ENUM (
  'wanted',
  'found',
  'done'
);

ALTER TABLE public.wishlist_items
  ADD COLUMN IF NOT EXISTS wish_type public.wishlist_wish_type NOT NULL DEFAULT 'fruit',
  ADD COLUMN IF NOT EXISTS status public.wishlist_status NOT NULL DEFAULT 'wanted';

ALTER TABLE public.wishlist_items
  DROP CONSTRAINT IF EXISTS wishlist_items_user_species_key;

ALTER TABLE public.wishlist_items
  ADD CONSTRAINT wishlist_items_user_species_type_key
  UNIQUE (user_id, species_id, wish_type);

CREATE INDEX IF NOT EXISTS idx_wishlist_items_status
  ON public.wishlist_items (status);

CREATE INDEX IF NOT EXISTS idx_wishlist_items_wish_type
  ON public.wishlist_items (wish_type);
