import { useRef, useState } from 'react';
import { Loader2, Save, Sparkles, Users } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import type { Recipe, RecipeCategory } from '@/hooks/useRecipes';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { RecipeNutritionDisplay, readRecipeNutrition } from '@/components/RecipeNutritionDisplay';
import { captureRecipeFrames } from '@/lib/recipeVideo';
import { signMediaUrl, toCanonicalStorageUrl, parsePrivateStorageUrl } from '@/lib/signedMediaUrl';
import { trimVideoSegment } from '@/lib/trimVideo';

const NONE = '__none__';
interface Props { recipe: Recipe; categories: RecipeCategory[]; onClose: () => void; onSaved: () => Promise<void> }
export function RecipeEditorDialog({ recipe, categories, onClose, onSaved }: Props) {
  const { user } = useAuth();
  const video = useRef<HTMLVideoElement>(null);
  const [name, setName] = useState(recipe.name); const [ingredients, setIngredients] = useState(recipe.ingredients);
  const [preparation, setPreparation] = useState(recipe.preparation_method ?? '');
  const [servings, setServings] = useState(String(recipe.servings)); const [category, setCategory] = useState(recipe.category_id ?? NONE);
  const [nutrition, setNutrition] = useState(readRecipeNutrition(recipe.nutrition)); const [whole, setWhole] = useState(false);
  const [busy, setBusy] = useState(false); const [stage, setStage] = useState(''); const [error, setError] = useState<string | null>(null);
  const [src, setSrc] = useState(recipe.video_url); const [optimized, setOptimized] = useState(!!recipe.video_optimized_at);
  const save = async () => {
    if (!user || !name.trim() || !ingredients.trim()) return;
    const count = Number(servings);
    if (!Number.isInteger(count) || count < 1 || count > 100) { setError('Informe de 1 a 100 porções.'); return; }
    setBusy(true); setError(null);
    try {
      setStage('Salvando ingredientes…');
      const changed = ingredients.trim() !== recipe.ingredients || count !== recipe.servings;
      const { error: saveError } = await supabase.from('recipes').update({
        name: name.trim(), ingredients: ingredients.trim(), preparation_method: preparation.trim(), servings: count, category_id: category === NONE ? null : category,
        ...(changed ? { nutrition: null, analyzed_at: null, analysis_status: 'pending' } : {}),
      }).eq('id', recipe.id).eq('user_id', user.id);
      if (saveError) throw saveError;
      if (changed) setNutrition(null);
      let mediaUrl = src;
      if (!optimized) {
        setStage('Preparando vídeo sem áudio…');
        // Baixa pelo endpoint autenticado do storage: o mesmo link assinado já carregado pelo <video> pode vir do cache sem CORS e gerar "Failed to fetch".
        const source = parsePrivateStorageUrl(toCanonicalStorageUrl(src));
        let original: Blob | null = null;
        if (source) { const { data: file } = await supabase.storage.from(source.bucket).download(source.path); original = file; }
        if (!original) {
          const signed = await signMediaUrl(toCanonicalStorageUrl(src));
          if (!signed) throw new Error('Vídeo indisponível.');
          const response = await fetch(signed, { cache: 'no-store' }).catch(() => null);
          if (!response?.ok) throw new Error('Não foi possível baixar o vídeo. Tente novamente.');
          original = await response.blob();
        }
        const duration = video.current?.duration;
        if (!duration || !Number.isFinite(duration)) throw new Error('Aguarde o vídeo carregar antes de salvar.');
        const clip = await trimVideoSegment(original, 0, duration, {
          maxLongSide: Math.round(recipe.video_resolution * 16 / 9),
          onProgress: (ratio) => setStage(`Preparando vídeo sem áudio… ${Math.round(ratio * 100)}%`),
        });
        const path = `${user.id}/recipe-${recipe.id}-${Date.now()}.webm`;
        const { error: upload } = await supabase.storage.from('recipe-videos').upload(path, clip, { contentType: 'video/webm' });
        if (upload) throw new Error('Não foi possível salvar o vídeo preparado. Os ingredientes foram preservados.');
        const { data: url } = supabase.storage.from('recipe-videos').getPublicUrl(path);
        const { error: update } = await supabase.from('recipes').update({ video_url: url.publicUrl, video_optimized_at: new Date().toISOString() }).eq('id', recipe.id).eq('user_id', user.id);
        if (update) { await supabase.storage.from('recipe-videos').remove([path]); throw update; }
        const old = parsePrivateStorageUrl(toCanonicalStorageUrl(src));
        if (old?.bucket === 'recipe-videos') await supabase.storage.from(old.bucket).remove([old.path]);
        mediaUrl = await signMediaUrl(url.publicUrl) ?? url.publicUrl;
        setSrc(mediaUrl); setOptimized(true);
      }
      setStage('Lendo imagens do vídeo…');
      const frames = await captureRecipeFrames(mediaUrl);
      setStage('Analisando vídeo e ingredientes…');
      const { data, error: analysisError } = await supabase.functions.invoke('analyze-recipe', { body: { recipe_id: recipe.id, frames } });
      if (analysisError) {
        let message = analysisError.message;
        try { const payload = await (analysisError as { context?: Response }).context?.json(); if (typeof payload?.error === 'string') message = payload.error; } catch { /* preserva mensagem */ }
        throw new Error(message);
      }
      const result = readRecipeNutrition(data?.nutrition);
      if (!data?.success || !result) throw new Error('A IA não retornou uma análise válida. Seus ingredientes estão salvos.');
      setNutrition(result); toast.success('Receita salva e analisada');
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao salvar a receita.'); }
    finally { setBusy(false); setStage(''); await onSaved(); }
  };
  return <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
    <DialogContent className="flex max-h-[92dvh] min-w-0 flex-col overflow-hidden p-0 sm:max-w-2xl" onOpenAutoFocus={(event) => event.preventDefault()}>
      <DialogHeader className="shrink-0 px-6 pb-3 pt-6 pr-12"><DialogTitle className="break-words">{recipe.name}</DialogTitle><DialogDescription>Receita · {recipe.source === 'youtube' ? 'YouTube' : 'Instagram'}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-x-hidden overflow-y-auto px-6 pb-5">
        <video ref={video} src={src} controls muted playsInline preload="metadata" className="max-h-[36dvh] w-full rounded-md bg-muted object-contain" />
        {nutrition && <section className="space-y-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Classificação nutricional</h3><Button size="sm" variant="outline" onClick={() => setWhole((value) => !value)}><Users className="mr-2 h-4 w-4" />{whole ? 'Por porção' : 'Receita inteira'}</Button></div>
          <RecipeNutritionDisplay nutrition={nutrition} detailed total={whole} />
        </section>}
        <div className="space-y-2"><Label htmlFor="recipe-name">Nome da receita</Label><Input id="recipe-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} disabled={busy} /></div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="min-w-0 space-y-2"><Label>Categoria</Label><Select value={category} onValueChange={setCategory} disabled={busy}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value={NONE}>Sem categoria</SelectItem>{categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}</SelectContent></Select></div>
          <div className="space-y-2"><Label htmlFor="recipe-servings">Quantidade de porções</Label><Input id="recipe-servings" inputMode="numeric" value={servings} onChange={(event) => setServings(event.target.value.replace(/\D/g, '').slice(0, 3))} disabled={busy} /></div>
        </div>
        <div className="space-y-2"><Label htmlFor="recipe-ingredients">Ingredientes e quantidades</Label><Textarea id="recipe-ingredients" value={ingredients} onChange={(event) => setIngredients(event.target.value)} maxLength={12000} rows={6} disabled={busy} placeholder={'Ex.:\n2 ovos\n1 banana (100 g)\n30 g de aveia\n1 colher de chá de óleo'} /></div>
        <div className="space-y-2"><Label htmlFor="recipe-preparation">Modo de preparo</Label><Textarea id="recipe-preparation" value={preparation} onChange={(event) => setPreparation(event.target.value)} rows={6} disabled={busy} placeholder={'Ex.:\n1. Amasse a banana e misture com os ovos e a aveia.\n2. Aqueça uma frigideira untada.\n3. Doure a massa dos dois lados.'} /></div>
        {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter className="shrink-0 flex-wrap gap-2 border-t border-border px-6 py-3">
        {stage && <p role="status" className="w-full break-words text-sm text-muted-foreground">{stage}</p>}
        <Button variant="outline" onClick={onClose} disabled={busy}>Fechar</Button>
        <Button onClick={save} disabled={busy || recipe.analysis_status === 'analyzing' || !name.trim() || !ingredients.trim() || !servings || Number(servings) < 1 || Number(servings) > 100}>
          {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : nutrition ? <Sparkles className="mr-2 h-4 w-4" /> : <Save className="mr-2 h-4 w-4" />}{busy ? 'Aguarde…' : 'Salvar e analisar'}
        </Button>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}