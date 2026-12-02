import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Loader2, Plus, Trash2, Flag, FlagOff, Play } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { signMediaUrl, parsePrivateStorageUrl, toCanonicalStorageUrl } from '@/lib/signedMediaUrl';
import { trimVideoSegment } from '@/lib/trimVideo';

interface Segment { name: string; start: number | null; end: number | null }

interface Props {
  exerciseId: string | null;
  open: boolean;
  onOpenChange: (o: boolean) => void;
  resource?: 'exercise' | 'recipe';
  onSaved?: (ids: string[]) => Promise<void>;
}

const fmt = (s: number | null) => {
  if (s === null || Number.isNaN(s)) return '--:--';
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
};

/**
 * Divide um vídeo com vários exercícios em sequência: cada trecho marcado
 * (início/fim) vira um exercício da biblioteca usando o mesmo arquivo, para
 * o play pausar entre eles e permitir avançar/voltar.
 */
export function VideoSegmentsDialog({ exerciseId, open, onOpenChange, resource = 'exercise', onSaved }: Props) {
  const isRecipe = resource === 'recipe';
  const itemLabel = isRecipe ? 'receita' : 'exercício';
  const qc = useQueryClient();
  const videoRef = useRef<HTMLVideoElement>(null);
  const [row, setRow] = useState<Record<string, unknown> | null>(null);
  const [src, setSrc] = useState<string | null>(null);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [active, setActive] = useState(0);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !exerciseId) return;
    setRow(null); setSrc(null); setSegments([]);
    let cancel = false;
    (async () => {
      const { data } = await supabase.from(isRecipe ? 'recipes' : 'exercise_library').select('*').eq('id', exerciseId).maybeSingle();
      if (cancel || !data) return;
      setRow(data as Record<string, unknown>);
      setSrc(await signMediaUrl(data.video_url as string));
      setSegments([{ name: data.name as string, start: 'video_start_seconds' in data ? data.video_start_seconds ?? 0 : 0, end: 'video_end_seconds' in data ? data.video_end_seconds ?? null : null }]);
      setActive(0);
    })();
    return () => { cancel = true; };
  }, [open, exerciseId, isRecipe]);

  const now = () => Math.round((videoRef.current?.currentTime ?? 0) * 10) / 10;
  const update = (i: number, patch: Partial<Segment>) =>
    setSegments((prev) => prev.map((s, k) => (k === i ? { ...s, ...patch } : s)));

  const addSegment = () => {
    // O novo exercício entra no topo da lista, começando onde o anterior terminou.
    setSegments((prev) => [
      { name: `${(row?.name as string) ?? (isRecipe ? 'Receita' : 'Exercício')} (${prev.length + 1})`, start: prev[0]?.end ?? now(), end: null },
      ...prev,
    ]);
    setActive(0);
  };

  const preview = (s: Segment) => {
    const v = videoRef.current;
    if (!v || s.start === null) return;
    v.currentTime = s.start;
    void v.play();
  };

  const save = async () => {
    if (!row) return;
    for (const [i, s] of segments.entries()) {
      if (!s.name.trim()) return toast.error(`Dê um nome ao trecho ${i + 1}`);
      if (s.start === null || s.end === null) return toast.error(`Marque início e fim do trecho ${i + 1}`);
      if (s.end <= s.start) return toast.error(`No trecho ${i + 1}, o fim deve ser depois do início`);
      if (s.start < 0 || (videoRef.current && s.end > videoRef.current.duration)) return toast.error(`Confira os limites do trecho ${i + 1}`);
    }
    setSaving(true);
    try {
      // Baixa o vídeo original uma vez
      const res = await fetch(src ?? '', { cache: 'no-store' });
      if (!res.ok) throw new Error('Falha ao baixar o vídeo original');
      const source = await res.blob();
      if (isRecipe) {
        const { data: auth } = await supabase.auth.getUser();
        const uid = auth.user?.id;
        if (!uid || row.user_id !== uid) throw new Error('Sessão expirada ou receita indisponível.');
        const createdIds: string[] = []; const createdPaths: string[] = [];
        try {
          for (const [i, segment] of segments.entries()) {
            if (segment.start === null || segment.end === null) throw new Error('Marque o início e fim de cada receita.');
            const clip = await trimVideoSegment(source, segment.start, segment.end, {
              maxLongSide: Math.round(Number(row.video_resolution ?? 720) * 16 / 9),
              onProgress: (ratio) => setProgress(`Cortando receita ${i + 1} de ${segments.length}… ${Math.round(ratio * 100)}%`),
            });
            const path = `${uid}/recipe-clip-${row.id}-${i}-${Date.now()}.webm`;
            const { error: upload } = await supabase.storage.from('recipe-videos').upload(path, clip, { contentType: 'video/webm' });
            if (upload) throw upload;
            createdPaths.push(path);
            const { data: url } = supabase.storage.from('recipe-videos').getPublicUrl(path);
            const { data: recipe, error } = await supabase.from('recipes').insert({
              user_id: uid, name: segment.name.trim().slice(0, 200), source: row.source === 'youtube' ? 'youtube' : 'instagram', source_url: String(row.source_url),
              video_url: url.publicUrl, category_id: typeof row.category_id === 'string' ? row.category_id : null,
              ingredients: segments.length === 1 ? String(row.ingredients ?? '') : '', servings: segments.length === 1 ? Number(row.servings ?? 1) : 1,
              preparation_method: segments.length === 1 ? String(row.preparation_method ?? '') : '',
              video_resolution: Number(row.video_resolution ?? 720), video_optimized_at: new Date().toISOString(),
            }).select('id').single();
            if (error) throw error;
            createdIds.push(recipe.id);
          }
          const { error: remove } = await supabase.from('recipes').delete().eq('id', row.id as string).eq('user_id', uid);
          if (remove) throw remove;
        } catch (error) {
          if (createdIds.length) await supabase.from('recipes').delete().in('id', createdIds).eq('user_id', uid);
          if (createdPaths.length) await supabase.storage.from('recipe-videos').remove(createdPaths);
          throw error;
        }
        const original = parsePrivateStorageUrl(toCanonicalStorageUrl(row.video_url as string));
        if (original?.bucket === 'recipe-videos') await supabase.storage.from(original.bucket).remove([original.path]);
        await qc.invalidateQueries({ queryKey: ['recipes'] });
        toast.success(`${createdIds.length} receita(s) salvas`);
        onOpenChange(false); await onSaved?.(createdIds);
        return;
      }
      const { data: links } = await supabase
        .from('exercise_library_categories').select('category_id').eq('exercise_id', row.id as string);
      const { data: extras } = await supabase
        .from('exercise_library_extras').select('extra_id').eq('exercise_id', row.id as string);
      const { data: auth } = await supabase.auth.getUser();
      const uid = auth.user?.id;
      if (!uid) throw new Error('Sessão expirada');

      const {
        id: _id, created_at: _c, updated_at: _u, video_url: _v, video_hash: _h,
        body_analysis: _b, aesthetic_analysis: _a, mobility_analysis: _m, body_analyzed_at: _t,
        ...base
      } = row;

      for (const [i, s] of segments.entries()) {
        if (s.start === null || s.end === null) throw new Error('Marque o início e o fim de cada exercício');
        setProgress(`Cortando exercício ${i + 1} de ${segments.length}...`);
        const clip = await trimVideoSegment(source, s.start, s.end, {
          onProgress: (r) => setProgress(`Cortando exercício ${i + 1} de ${segments.length}... ${Math.round(r * 100)}%`),
        });
        setProgress(`Salvando exercício ${i + 1} de ${segments.length}...`);
        const path = `${uid}/clip-${row.id}-${i + 1}-${Date.now()}.webm`;
        const { error: upErr } = await supabase.storage
          .from('exercise-videos').upload(path, clip, { contentType: 'video/webm' });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from('exercise-videos').getPublicUrl(path);
        const { data: ex, error: insErr } = await supabase
          .from('exercise_library')
          .insert({
            ...base,
            name: s.name.trim(),
            video_type: 'upload',
            video_url: pub.publicUrl,
            video_start_seconds: null,
            video_end_seconds: null,
            video_optimized_at: new Date().toISOString(),
            skip_ai_analysis: false,
          } as never)
          .select('id')
          .single();
        if (insErr) throw insErr;
        if (links?.length) {
          await supabase.from('exercise_library_categories').insert(
            links.map((l) => ({ exercise_id: (ex as { id: string }).id, category_id: l.category_id })),
          );
        }
        if (extras?.length) {
          const { error: extraErr } = await supabase.from('exercise_library_extras').insert(
            extras.map((extra) => ({ exercise_id: (ex as { id: string }).id, extra_id: extra.extra_id })),
          );
          if (extraErr) throw extraErr;
        }
      }

      // O vídeo completo é substituído pelos exercícios cortados
      await supabase.from('exercise_library').delete().eq('id', row.id as string);
      await qc.invalidateQueries({ queryKey: ['exercise-library'] });
      toast.success(`${segments.length} exercício(s) criados — a análise roda em segundo plano`);
      onOpenChange(false);
    } catch (e) {
      toast.error((e as Error).message || 'Falha ao salvar os trechos');
    } finally {
      setSaving(false);
      setProgress(null);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !saving && onOpenChange(o)}>
      <DialogContent className="flex min-w-0 flex-col overflow-hidden p-0 sm:max-w-2xl" onOpenAutoFocus={(e) => e.preventDefault()}>
        <DialogHeader className="shrink-0 px-6 pt-6">
          <DialogTitle>{isRecipe ? 'Marcar receitas do vídeo' : 'Marcar exercícios do vídeo'}</DialogTitle>
          <DialogDescription>
            {isRecipe ? 'Cada trecho marcado vira uma receita própria. Depois, informe os ingredientes para analisar a nutrição. O vídeo completo é substituído pelos cortes.' : 'Toque o vídeo e use "Início" e "Fim" para marcar cada exercício. Ao salvar, cada trecho é cortado e vira um vídeo próprio na biblioteca, com análise como os demais. O vídeo completo é substituído pelos cortes. Mantenha esta janela aberta até terminar.'}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
          {!src ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
          ) : (
            <video ref={videoRef} src={src} controls muted playsInline className="max-h-[40vh] w-full rounded-md bg-muted" />
          )}
          <div className="space-y-2">
            <Button variant="outline" className="w-full" onClick={addSegment} disabled={!src}>
              <Plus className="mr-1 h-4 w-4" /> Adicionar {itemLabel}
            </Button>
            {segments.map((s, i) => (
              <div
                key={i}
                onClick={() => setActive(i)}
                className={`min-w-0 space-y-2 rounded-md border p-3 ${i === active ? 'border-primary' : 'border-border'}`}
              >
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 text-sm font-medium">{i + 1}.</span>
                  <Input value={s.name} onChange={(e) => update(i, { name: e.target.value })} className="min-w-0 flex-1" />
                  {segments.length > 1 && (
                    <Button size="icon" variant="ghost" className="shrink-0" title="Remover trecho"
                      onClick={(e) => { e.stopPropagation(); setSegments((p) => p.filter((_, k) => k !== i)); setActive(0); }}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <Button size="sm" variant="outline" onClick={() => update(i, { start: now() })}>
                    <Flag className="mr-1 h-4 w-4" /> Início {fmt(s.start)}
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => update(i, { end: now() })}>
                    <FlagOff className="mr-1 h-4 w-4" /> Fim {fmt(s.end)}
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => preview(s)} disabled={s.start === null}>
                    <Play className="mr-1 h-4 w-4" /> Ver trecho
                  </Button>
                </div>
              </div>
            ))}
          </div>
        </div>
        <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-4">
          {progress && <p className="mr-auto self-center text-sm text-muted-foreground">{progress}</p>}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Cancelar</Button>
          <Button onClick={save} disabled={saving || !row}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : `Salvar ${segments.length} ${itemLabel}(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
