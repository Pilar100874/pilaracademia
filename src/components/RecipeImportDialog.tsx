import { useState } from 'react';
import { Youtube, Instagram, Download, Loader2, Settings, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { buildVideoImportRequest, type VideoImportSource } from '@/lib/videoImport';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '@/components/ui/select';
import { Collapsible, CollapsibleTrigger, CollapsibleContent } from '@/components/ui/collapsible';
import { RapidApiSettingsCard } from '@/components/RapidApiSettingsCard';
import { ApifySettingsCard } from '@/components/ApifySettingsCard';
import { useIsMaster } from '@/hooks/useIsMaster';
import { beginImport, endImport } from '@/lib/libraryBgJob';
import type { RecipeCategory } from '@/hooks/useRecipes';

const NONE = '__none__', NEW = '__new__';
interface Props {
  open: boolean; onOpenChange: (value: boolean) => void; categories: RecipeCategory[];
  createCategory: (name: string) => Promise<RecipeCategory>; onImported: (id: string, cut: boolean) => Promise<void>;
}
export function RecipeImportDialog({ open, onOpenChange, categories, createCategory, onImported }: Props) {
  const [source, setSource] = useState<VideoImportSource | null>(null);
  const [url, setUrl] = useState(''); const [name, setName] = useState('');
  const [category, setCategory] = useState(NONE); const [categoryName, setCategoryName] = useState('');
  const [quality, setQuality] = useState('720'); const [cut, setCut] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const { isMaster } = useIsMaster();
  const run = async () => {
    if (!source) return;
    setBusy(true); setError(null); beginImport();
    try {
      let categoryId = category === NONE ? null : category;
      if (category === NEW) categoryId = (await createCategory(categoryName)).id;
      const request = buildVideoImportRequest(source, { url, name, categoryId, quality, markExercises: false, destination: 'recipe' });
      const { data, error: failure } = await supabase.functions.invoke(request.functionName, { body: { ...request.body, quality } });
      if (failure) {
        let message = 'Não foi possível importar o vídeo.';
        try { const payload = await (failure as { context?: Response }).context?.json(); if (typeof payload?.error === 'string') message = payload.error; } catch { /* preserva mensagem segura */ }
        throw new Error(message);
      }
      if (!data?.success) throw new Error(data?.error || 'Nenhum vídeo encontrado.');
      const ids: string[] = source === 'youtube' ? [data.id] : (data.created ?? []).map((row: { id: string }) => row.id);
      if (!ids[0]) throw new Error('Nenhuma receita foi salva.');
      if (data.errors?.length) toast.warning(`${data.errors.length} vídeo(s) não foram importados.`);
      toast.success(`${ids.length} receita(s) importada(s)`);
      await onImported(ids[0], cut);
      onOpenChange(false);
    } catch (failure) { setError(failure instanceof Error ? failure.message : 'Falha ao importar.'); }
    finally { setBusy(false); endImport(); }
  };
  return <Dialog open={open} onOpenChange={(value) => !busy && onOpenChange(value)}>
    <DialogContent className="flex max-h-[90dvh] min-w-0 flex-col overflow-hidden p-0" onOpenAutoFocus={(event) => event.preventDefault()}>
      <DialogHeader className="shrink-0 px-6 pb-3 pt-6 pr-12"><DialogTitle>Importar receita</DialogTitle><DialogDescription>{source ? `${source === 'youtube' ? 'YouTube' : 'Instagram'} · Receita em vídeo público` : 'De onde será o vídeo?'}</DialogDescription></DialogHeader>
      <div className="min-h-0 flex-1 space-y-4 overflow-x-hidden overflow-y-auto px-6 pb-4">
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Origem da receita">
          {(['youtube', 'instagram'] as const).map((value) => <Button key={value} variant={source === value ? 'default' : 'outline'} aria-pressed={source === value} disabled={busy} onClick={() => { if (source !== value) setUrl(''); setSource(value); setError(null); }}>
            {value === 'youtube' ? <Youtube className="mr-2 h-4 w-4 shrink-0" /> : <Instagram className="mr-2 h-4 w-4 shrink-0" />}{value === 'youtube' ? 'YouTube' : 'Instagram'}
          </Button>)}
        </div>
        {source && <>
          <div className="space-y-2"><Label htmlFor="recipe-import-url">Link do vídeo</Label><Input id="recipe-import-url" value={url} onChange={(event) => setUrl(event.target.value)} disabled={busy} placeholder={source === 'youtube' ? 'https://youtube.com/watch?v=...' : 'https://www.instagram.com/reel/...'} /></div>
          <div className="space-y-2"><Label htmlFor="recipe-import-name">Nome (opcional)</Label><Input id="recipe-import-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={200} disabled={busy} placeholder="Ex.: Panqueca de banana" /></div>
          <div className="space-y-2"><Label>Categoria</Label><Select value={category} onValueChange={setCategory} disabled={busy}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>
            <SelectItem value={NONE}>Sem categoria</SelectItem>{categories.map((item) => <SelectItem key={item.id} value={item.id}>{item.name}</SelectItem>)}<SelectItem value={NEW}>+ Criar nova categoria</SelectItem>
          </SelectContent></Select></div>
          {category === NEW && <div className="space-y-2"><Label htmlFor="recipe-import-category">Nome da nova categoria</Label><Input id="recipe-import-category" value={categoryName} onChange={(event) => setCategoryName(event.target.value)} maxLength={120} disabled={busy} placeholder="Ex.: Café da manhã" /></div>}
          <div className="space-y-2"><Label>Resolução</Label><Select value={quality} onValueChange={setQuality} disabled={busy}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent>{['360', '480', '720', '1080'].map((value) => <SelectItem key={value} value={value}>{value}p</SelectItem>)}</SelectContent></Select></div>
          <div className="flex items-start gap-2"><Checkbox id="recipe-cut" checked={cut} onCheckedChange={(value) => setCut(value === true)} disabled={busy} /><Label htmlFor="recipe-cut" className="min-w-0 leading-relaxed">Marcar início e fim de receitas no vídeo</Label></div>
          {(source === 'youtube' || isMaster) && <Collapsible><CollapsibleTrigger className="flex w-full min-w-0 items-center justify-between gap-2 rounded-md border border-border bg-muted/30 px-3 py-2 text-sm" disabled={busy}><span className="flex min-w-0 items-center gap-2 text-left"><Settings className="h-4 w-4 shrink-0" />{source === 'youtube' ? 'Configurar chave RapidAPI' : 'Configurar token Apify'}</span><ChevronDown className="h-4 w-4 shrink-0" /></CollapsibleTrigger><CollapsibleContent className="pt-3">{source === 'youtube' ? <RapidApiSettingsCard /> : <ApifySettingsCard />}</CollapsibleContent></Collapsible>}
        </>}
        {busy && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Importando o vídeo…</p>}
        {error && <p role="alert" className="break-words text-sm text-destructive">{error}</p>}
      </div>
      <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-3"><Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>Cancelar</Button><Button onClick={run} disabled={busy || !source || !url.trim() || (category === NEW && !categoryName.trim())}>{busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />}Importar</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}