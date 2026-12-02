CREATE TABLE public.recipe_categories (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 120),
 created_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(user_id, name),
 UNIQUE(id, user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipe_categories TO authenticated;
GRANT ALL ON public.recipe_categories TO service_role;
ALTER TABLE public.recipe_categories ENABLE ROW LEVEL SECURITY;
CREATE POLICY recipe_categories_select ON public.recipe_categories FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY recipe_categories_insert ON public.recipe_categories FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY recipe_categories_update ON public.recipe_categories FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY recipe_categories_delete ON public.recipe_categories FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE TABLE public.recipes (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 user_id uuid NOT NULL,
 name text NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 200),
 source text NOT NULL CHECK (source IN ('youtube','instagram')),
 source_url text NOT NULL,
 video_url text NOT NULL,
 category_id uuid,
 ingredients text NOT NULL DEFAULT '',
 servings integer NOT NULL DEFAULT 1 CHECK (servings BETWEEN 1 AND 100),
 nutrition jsonb,
 analysis_status text NOT NULL DEFAULT 'pending' CHECK (analysis_status IN ('pending','analyzing','complete','error')),
 analysis_error text,
 analyzed_at timestamptz,
 video_optimized_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(category_id,user_id) REFERENCES public.recipe_categories(id,user_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.recipes TO authenticated;
GRANT ALL ON public.recipes TO service_role;
ALTER TABLE public.recipes ENABLE ROW LEVEL SECURITY;
CREATE POLICY recipes_select ON public.recipes FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY recipes_insert ON public.recipes FOR INSERT TO authenticated WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY recipes_update ON public.recipes FOR UPDATE TO authenticated USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY recipes_delete ON public.recipes FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE INDEX recipes_owner_created_idx ON public.recipes(user_id,created_at DESC);
CREATE INDEX recipe_categories_owner_idx ON public.recipe_categories(user_id);
CREATE TRIGGER recipes_updated_at BEFORE UPDATE ON public.recipes FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();
CREATE POLICY recipe_video_select ON storage.objects FOR SELECT TO authenticated USING (bucket_id='recipe-videos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY recipe_video_insert ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id='recipe-videos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY recipe_video_update ON storage.objects FOR UPDATE TO authenticated USING (bucket_id='recipe-videos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text) WITH CHECK (bucket_id='recipe-videos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);
CREATE POLICY recipe_video_delete ON storage.objects FOR DELETE TO authenticated USING (bucket_id='recipe-videos' AND (storage.foldername(name))[1]=(SELECT auth.uid())::text);