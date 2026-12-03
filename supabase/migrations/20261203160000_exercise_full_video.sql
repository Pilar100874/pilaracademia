ALTER TABLE public.exercise_library ADD COLUMN IF NOT EXISTS is_full_video boolean NOT NULL DEFAULT false;
