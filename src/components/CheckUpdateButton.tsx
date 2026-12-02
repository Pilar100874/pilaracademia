import { useState } from "react";
import { RefreshCw, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { applyServiceWorkerUpdate } from "@/lib/serviceWorkerUpdate";

/**
 * Botão "Verificar atualização" — força um check no service worker.
 * - Se houver versão nova esperando, aplica e recarrega.
 * - Caso contrário, avisa que já está na versão mais recente.
 */
export function CheckUpdateButton() {
  const [busy, setBusy] = useState(false);

  const check = async () => {
    setBusy(true);
    try {
      if (!("serviceWorker" in navigator)) {
        toast.success("Recarregando para buscar a versão mais recente…");
        setTimeout(() => window.location.reload(), 600);
        return;
      }

      const reg = await navigator.serviceWorker.getRegistration();

      if (!reg) {
        toast.success("Recarregando…");
        setTimeout(() => window.location.reload(), 600);
        return;
      }

      // Pede ao SW para checar nova versão no servidor.
      await reg.update().catch(() => {});

      const applyWaitingUpdate = async () => {
        toast.success("Nova versão encontrada — atualizando…");
        await applyServiceWorkerUpdate({
          registration: reg,
          serviceWorker: navigator.serviceWorker,
          cacheStorage: window.caches,
          reload: () => window.location.reload(),
        });
      };

      if (reg.waiting) {
        await applyWaitingUpdate();
        return;
      }

      // Pequena espera para o "installing" virar "waiting".
      if (reg.installing) {
        const installing = reg.installing;
        await new Promise<void>((resolve) => {
          const timer = setTimeout(resolve, 4000);
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" || installing.state === "redundant") {
              clearTimeout(timer);
              resolve();
            }
          });
        });
        if (reg.waiting) {
          await applyWaitingUpdate();
          return;
        }
      }

      toast.success("Você já está na versão mais recente.");
    } catch {
      toast.error("Não foi possível verificar agora. Tentando recarregar…");
      setTimeout(() => window.location.reload(), 600);
    } finally {
      setTimeout(() => setBusy(false), 1200);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      onClick={check}
      disabled={busy}
      className="gap-2"
    >
      {busy ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <RefreshCw className="h-4 w-4" />
      )}
      {busy ? "Verificando..." : "Verificar atualização"}
    </Button>
  );
}
