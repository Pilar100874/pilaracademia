export const SERVICE_WORKER_UPDATE_TIMEOUT_MS = 8_000;

type UpdateResult = "activated" | "reloaded" | "reset";

interface ApplyServiceWorkerUpdateOptions {
  registration?: ServiceWorkerRegistration | null;
  serviceWorker: ServiceWorkerContainer;
  cacheStorage?: CacheStorage;
  reload: () => void;
  timeoutMs?: number;
}

async function resetStalledRegistration(
  registration: ServiceWorkerRegistration,
  serviceWorker: ServiceWorkerContainer,
  cacheStorage?: CacheStorage,
) {
  try {
    const registrations = await serviceWorker.getRegistrations().catch(() => [registration]);
    const targets = registrations.length > 0 ? registrations : [registration];
    await Promise.all(targets.map((item) => item.unregister().catch(() => false)));
  } catch {
    await registration.unregister().catch(() => false);
  }

  if (!cacheStorage) return;

  // CacheStorage não contém login, senha ou dados do banco. Limpar esses
  // arquivos só é necessário quando o worker antigo não consegue ser ativado.
  try {
    const keys = await cacheStorage.keys();
    await Promise.all(keys.map((key) => cacheStorage.delete(key)));
  } catch {
    // A recarga ainda pode concluir a atualização sem a limpeza do cache.
  }
}

/**
 * Ativa uma versão que está aguardando e sempre encontra uma saída:
 * recarrega quando ela assume o controle ou remove o registro travado antes
 * de recarregar. Assim o botão não depende indefinidamente de controllerchange.
 */
export async function applyServiceWorkerUpdate({
  registration,
  serviceWorker,
  cacheStorage,
  reload,
  timeoutMs = SERVICE_WORKER_UPDATE_TIMEOUT_MS,
}: ApplyServiceWorkerUpdateOptions): Promise<UpdateResult> {
  let current: ServiceWorkerRegistration | null | undefined;
  try {
    current = registration ?? (await serviceWorker.getRegistration());
  } catch {
    reload();
    return "reloaded";
  }

  const waiting = current?.waiting;
  if (!current || !waiting) {
    reload();
    return "reloaded";
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  let onControllerChange: (() => void) | undefined;
  let activated = false;

  try {
    const controlled = new Promise<true>((resolve) => {
      onControllerChange = () => resolve(true);
      serviceWorker.addEventListener("controllerchange", onControllerChange, { once: true });
    });
    const timedOut = new Promise<false>((resolve) => {
      timer = setTimeout(() => resolve(false), timeoutMs);
    });

    waiting.postMessage({ type: "SKIP_WAITING" });
    activated = await Promise.race([controlled, timedOut]);
  } catch {
    activated = false;
  } finally {
    if (timer) clearTimeout(timer);
    if (onControllerChange) {
      serviceWorker.removeEventListener("controllerchange", onControllerChange);
    }
  }

  if (!activated) {
    await resetStalledRegistration(current, serviceWorker, cacheStorage);
  }

  reload();
  return activated ? "activated" : "reset";
}
