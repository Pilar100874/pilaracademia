import { useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { signRowsMedia, parsePrivateStorageUrl, toCanonicalStorageUrl } from '@/lib/signedMediaUrl';
import type { Tables } from '@/integrations/supabase/types';

export type Recipe = Tables<'recipes'>;
export type RecipeCategory = Tables<'recipe_categories'>;

export function useRecipes() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ['recipes', user?.id] });
  const query = useQuery({
    queryKey: ['recipes', user?.id], enabled: !!user,
    queryFn: async () => {
      if (!user) return [] as Recipe[];
      const rows: Recipe[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('recipes').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).order('id').range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
      }
      return signRowsMedia(rows, ['video_url']);
    },
    refetchInterval: 15000,
  });
  const categoryQuery = useQuery({
    queryKey: ['recipe-categories', user?.id], enabled: !!user,
    queryFn: async () => {
      if (!user) return [] as RecipeCategory[];
      const rows: RecipeCategory[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from('recipe_categories').select('*').eq('user_id', user.id).order('name').order('id').range(from, from + 999);
        if (error) throw error;
        rows.push(...data); if (data.length < 1000) break;
      }
      return rows;
    },
  });
  const createCategory = async (name: string) => {
    if (!user) throw new Error('Faça login para criar categorias.');
    const { data, error } = await supabase.from('recipe_categories').insert({ name: name.trim(), user_id: user.id }).select().single();
    if (error) throw new Error(error.code === '23505' ? 'Já existe uma categoria com este nome.' : 'Não foi possível criar a categoria.');
    await qc.invalidateQueries({ queryKey: ['recipe-categories', user.id] }); return data;
  };
  const deleteCategory = async (id: string) => {
    if (!user) throw new Error('Sessão expirada.');
    const { error: unlink } = await supabase.from('recipes').update({ category_id: null }).eq('category_id', id).eq('user_id', user.id);
    if (unlink) throw unlink;
    const { error } = await supabase.from('recipe_categories').delete().eq('id', id).eq('user_id', user.id);
    if (error) throw error;
    await Promise.all([refresh(), qc.invalidateQueries({ queryKey: ['recipe-categories', user.id] })]);
  };
  const deleteRecipe = async (recipe: Recipe) => {
    if (!user) throw new Error('Sessão expirada.');
    const canonical = toCanonicalStorageUrl(recipe.video_url);
    const media = parsePrivateStorageUrl(canonical);
    const { error } = await supabase.from('recipes').delete().eq('id', recipe.id).eq('user_id', user.id);
    if (error) throw error;
    if (media?.bucket === 'recipe-videos') await supabase.storage.from(media.bucket).remove([media.path]);
    await refresh();
  };
  return { recipes: query.data ?? [], categories: categoryQuery.data ?? [], isLoading: query.isLoading || categoryQuery.isLoading,
    error: query.error || categoryQuery.error, refresh, createCategory, deleteCategory, deleteRecipe };
}