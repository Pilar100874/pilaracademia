import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Youtube, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { beginImport, endImport } from '@/lib/libraryBgJob';

const NONE = '__none__';

interface Props {
  categories: { id: string; name: string }[];
  defaultCategoryId: string | null;
}

/** Importa vídeos do YouTube para a biblioteca, sem análise por IA. */
export function YoutubeImportDialog({ categories, defaultCategoryId }: Props) {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [name, setName] = useState('');
  const [category, setCategory] = useState(NONE);
  const [quality, setQuality] = useState('720');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const reset = () => {
    setUrl(''); setName(''); setError(null); setDone(null);
    setCategory(defaultCategoryId ?? NONE);
  };

  const run = async () => {
    setBusy(true); setError(null);
    beginImport();
    try {
      const { data, error: err } = await supabase.functions.invoke('import-youtube', {
        body: {
          url: url.trim(),
          name: name.trim() || undefined,
          category_id: category === NONE ? null : category,
          quality,
        },
      });
      if (err) {
        let msg = err.message;
        try {
          const p = await (err as { context?: Response }).context?.json();
          if (p?.error) msg = typeof p.error === 'string' ? p.error : 'Dados inválidos';
        } catch { /* ignore */ }
        setError(msg);
        return;
      }
      await qc.invalidateQueries({ queryKey: ['exercise-library'] });
      setDone(data?.name ?? 'Vídeo');
      toast.success('Vídeo do YouTube importado');
    } finally {
      setBusy(false);
      endImport();
    }
  };

  return (
    <>
      <Button variant="outline" size="sm" onClick={() => { reset(); setOpen(true); }} title="Importar vídeo do YouTube">
        <Youtube className="h-4 w-4 mr-1" />
        YouTube
      </Button>
      <Dialog open={open} onOpenChange={(o) => !busy && setOpen(o)}>
        <DialogContent className="flex min-w-0 flex-col overflow-hidden p-0 sm:max-w-md" onOpenAutoFocus={(e) => e.preventDefault()}>
          <DialogHeader className="shrink-0 px-6 pt-6">
            <DialogTitle>Importar do YouTube</DialogTitle>
            <DialogDescription>
              O vídeo é baixado para a biblioteca e tem a resolução ajustada. Não passa por análise de exercício.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 py-4">
            {done ? (
              <div className="flex items-start gap-2 rounded-md border border-border p-3 text-sm">
                <CheckCircle2 className="h-5 w-5 shrink-0 text-primary" />
                <span className="min-w-0 break-words">"{done}" foi adicionado à biblioteca.</span>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="yt-url">Link do vídeo</Label>
                  <Input id="yt-url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://youtube.com/watch?v=... ou /shorts/..." disabled={busy} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="yt-name">Nome do exercício (opcional)</Label>
                  <Input id="yt-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Usa o título do vídeo" disabled={busy} />
                </div>
                <div className="space-y-1.5">
                  <Label>Categoria</Label>
                  <Select value={category} onValueChange={setCategory} disabled={busy}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>Sem categoria</SelectItem>
                      {categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label>Resolução</Label>
                  <Select value={quality} onValueChange={setQuality} disabled={busy}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {['360', '480', '720', '1080'].map((q) => <SelectItem key={q} value={q}>{q}p</SelectItem>)}
                    </SelectContent>
                  </Select>
                </div>
                {error && <p className="break-words text-sm text-destructive">{error}</p>}
              </>
            )}
          </div>
          <DialogFooter className="shrink-0 gap-2 border-t border-border px-6 py-4">
            {done ? (
              <>
                <Button variant="outline" onClick={reset}>Importar outro</Button>
                <Button onClick={() => setOpen(false)}>Fechar</Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancelar</Button>
                <Button onClick={run} disabled={busy || !url.trim()}>
                  {busy ? <><Loader2 className="h-4 w-4 mr-1 animate-spin" /> Importando...</> : 'Importar'}
                </Button>
              </>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
