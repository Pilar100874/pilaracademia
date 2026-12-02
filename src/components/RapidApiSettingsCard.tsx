import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { ExternalLink, Youtube, KeyRound, Loader2, BookOpen } from 'lucide-react';

/** Chave pessoal do RapidAPI para importar vídeos do YouTube (fallback: RAPIDAPI_KEY do servidor). */
export function RapidApiSettingsCard() {
  const { user } = useAuth();
  const [token, setToken] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [hasSavedToken, setHasSavedToken] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    (async () => {
      const { data } = await supabase
        .from('user_settings')
        .select('rapidapi_key')
        .eq('user_id', user.id)
        .maybeSingle();
      if (cancelled) return;
      if (data?.rapidapi_key) {
        setHasSavedToken(true);
        setToken(''); // não exibe o valor por segurança
      } else {
        setHasSavedToken(false);
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [user]);

  const handleSave = async () => {
    if (!user) return;
    const trimmed = token.trim();
    if (!trimmed) {
      toast.error('Informe uma chave válida');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_settings')
        .upsert(
          { user_id: user.id, rapidapi_key: trimmed },
          { onConflict: 'user_id' },
        );
      if (error) throw error;
      setHasSavedToken(true);
      setToken('');
      toast.success('Chave RapidAPI salva');
    } catch (e) {
      toast.error((e as Error).message || 'Falha ao salvar chave');
    } finally {
      setSaving(false);
    }
  };

  const handleClear = async () => {
    if (!user) return;
    setSaving(true);
    try {
      const { error } = await supabase
        .from('user_settings')
        .upsert(
          { user_id: user.id, rapidapi_key: null },
          { onConflict: 'user_id' },
        );
      if (error) throw error;
      setHasSavedToken(false);
      setToken('');
      toast.success('Chave removida — usaremos a chave padrão do servidor');
    } catch (e) {
      toast.error((e as Error).message || 'Falha ao remover chave');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card-compact space-y-4">
      <div className="flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-500/10">
          <Youtube className="h-5 w-5 text-red-500" />
        </div>
        <div className="flex-1">
          <h2 className="font-semibold">Importação do YouTube</h2>
          <p className="text-xs text-muted-foreground">
            Chave RapidAPI usada para baixar vídeos
          </p>
        </div>
      </div>

      {/* Status */}
      <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
        {loading ? (
          <span className="text-muted-foreground flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando...
          </span>
        ) : hasSavedToken ? (
          <span className="text-green-600 dark:text-green-500 font-medium">
            ✓ Chave pessoal configurada
          </span>
        ) : (
          <span className="text-muted-foreground">
            Usando a chave padrão do servidor (se houver)
          </span>
        )}
      </div>

      {/* Links externos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <Button
          asChild
          variant="outline"
          className="h-11 rounded-xl justify-start"
        >
          <a
            href="https://rapidapi.com/auth/sign-up"
            target="_blank"
            rel="noopener noreferrer"
          >
            <ExternalLink className="h-4 w-4 mr-2" />
            Criar conta RapidAPI
          </a>
        </Button>
        <Button
          asChild
          variant="outline"
          className="h-11 rounded-xl justify-start"
        >
          <a
            href="https://rapidapi.com/uzapishop/api/youtube-video-audio-downloader-api2/pricing"
            target="_blank"
            rel="noopener noreferrer"
          >
            <KeyRound className="h-4 w-4 mr-2" />
            Assinar plano gratuito
          </a>
        </Button>
      </div>

      {/* Manual */}
      <Accordion type="single" collapsible>
        <AccordionItem value="manual" className="border rounded-xl px-3">
          <AccordionTrigger className="text-sm hover:no-underline">
            <span className="flex items-center gap-2">
              <BookOpen className="h-4 w-4" />
              Como configurar (passo a passo)
            </span>
          </AccordionTrigger>
          <AccordionContent>
            <ol className="text-sm space-y-2 text-muted-foreground list-decimal pl-5">
              <li>Crie uma conta gratuita em rapidapi.com.</li>
              <li>Abra o serviço <span className="font-medium text-foreground">YouTube Video &amp; Audio Downloader API</span> e assine o plano <span className="font-medium text-foreground">Basic (gratuito)</span>.</li>
              <li>Na aba do serviço, copie o valor de <span className="font-medium text-foreground">X-RapidAPI-Key</span>.</li>
              <li>Cole a chave no campo abaixo e clique em "Salvar chave".</li>
              <li>Pronto! Use o botão "YouTube" na biblioteca de exercícios.</li>
            </ol>
            <p className="text-xs text-muted-foreground mt-3">
              A chave fica salva de forma privada no seu perfil e só é usada pelo servidor.
            </p>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      {/* Campo do token */}
      <div className="space-y-2">
        <Label className="text-sm font-medium">
          {hasSavedToken ? 'Substituir chave' : 'Chave RapidAPI (X-RapidAPI-Key)'}
        </Label>
        <Input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder={
            hasSavedToken ? 'Cole uma nova chave para substituir' : 'Cole sua X-RapidAPI-Key'
          }
          disabled={saving || loading}
          className="h-12 rounded-xl font-mono text-sm"
          autoComplete="off"
        />
      </div>

      <div className="flex gap-2">
        <Button
          onClick={handleSave}
          disabled={saving || loading || !token.trim()}
          className="flex-1 h-11 rounded-xl"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Salvar chave'}
        </Button>
        {hasSavedToken && (
          <Button
            variant="outline"
            onClick={handleClear}
            disabled={saving || loading}
            className="h-11 rounded-xl"
          >
            Remover
          </Button>
        )}
      </div>
    </div>
  );
}
