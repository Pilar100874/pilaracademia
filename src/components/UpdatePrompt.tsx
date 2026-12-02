import { useEffect, useState } from "react";
import { RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { applyServiceWorkerUpdate } from "@/lib/serviceWorkerUpdate";

const isPreviewOrIframe = (() => {
  if (typeof window === "undefined") return false;
  const isPreviewHost =
    window.location.hostname.includes("id-preview--") ||
    window.location.hostname.includes("lovableproject.com");
  try {
    return isPreviewHost || window.self !== window.top;
  } catch {
    return true;
  }
})();

export function UpdatePrompt() {
  const [needRefresh, setNeedRefresh] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);

  useEffect(() => {
    if (isPreviewOrIframe) return;
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;

    let cancelled = false;
    let activeReg: ServiceWorkerRegistration | null = null;
    let pollInterval: ReturnType<typeof setInterval> | undefined;

    const recheck = () => activeReg?.update().catch(() => {});
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") recheck();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) recheck();
    };

    const setupWaiting = (reg: ServiceWorkerRegistration) => {
      setRegistration(reg);
      if (reg.waiting) setNeedRefresh(true);

      reg.addEventListener("updatefound", () => {
        const newWorker = reg.installing;
        if (!newWorker) return;
        newWorker.addEventListener("statechange", () => {
          if (newWorker.state === "installed" && navigator.serviceWorker.controller) {
            setNeedRefresh(true);
          }
        });
      });
    };

    const startPolling = (reg: ServiceWorkerRegistration) => {
      activeReg = reg;
      // Immediate check so the banner can surface on the auth/login screen.
      reg.update().catch(() => {});
      // Check every 60s while the tab is open (browser & PWA).
      pollInterval = setInterval(() => {
        reg.update().catch(() => {});
      }, 60 * 1000);
      // Also re-check whenever the tab becomes visible / focused.
      document.addEventListener("visibilitychange", onVisibilityChange);
      window.addEventListener("focus", recheck);
      // iOS PWA restores from bgcache via pageshow — also recheck there.
      window.addEventListener("pageshow", onPageShow);
    };

    // Dynamically import the virtual register module from vite-plugin-pwa.
    import("virtual:pwa-register")
      .then(({ registerSW }) => {
        if (cancelled) return;
        registerSW({
          immediate: true,
          onRegisteredSW(_swUrl, reg) {
            if (cancelled || !reg) return;
            setupWaiting(reg);
            startPolling(reg);
          },
          onNeedRefresh() {
            setNeedRefresh(true);
          },
        });
      })
      .catch(() => {
        navigator.serviceWorker.getRegistration().then((reg) => {
          if (!cancelled && reg) {
            setupWaiting(reg);
            startPolling(reg);
          }
        });
      });

    // Re-check for new versions on auth state changes (login, token refresh).
    const { data: authSub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "INITIAL_SESSION") {
        recheck();
      }
    });

    return () => {
      cancelled = true;
      authSub.subscription.unsubscribe();
      if (pollInterval) clearInterval(pollInterval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("focus", recheck);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, []);

  const applyUpdate = async () => {
    if (updating) return;
    setUpdating(true);

    await applyServiceWorkerUpdate({
      registration,
      serviceWorker: navigator.serviceWorker,
      cacheStorage: window.caches,
      reload: () => window.location.reload(),
    });
  };

  if (!needRefresh) return null;

  return (
    <div className="fixed bottom-20 inset-x-0 z-[100] flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto bg-card border border-border rounded-md shadow-lg px-4 py-3 flex items-center gap-3 max-w-md w-full">
        <RefreshCw className={`h-5 w-5 text-primary shrink-0 ${updating ? "animate-spin" : ""}`} />
        <div className="flex-1 min-w-0">
          <p className="font-serif text-base leading-tight">Nova versão disponível</p>
          <p className="text-xs text-muted-foreground">
            {updating ? "Concluindo a atualização…" : "Atualize para usar a versão mais recente."}
          </p>
        </div>
        <Button size="sm" onClick={applyUpdate} disabled={updating}>
          {updating ? "Atualizando..." : "Atualizar"}
        </Button>
        <button
          type="button"
          aria-label="Dispensar"
          onClick={() => setNeedRefresh(false)}
          disabled={updating}
          className="text-muted-foreground hover:text-foreground disabled:opacity-50"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
