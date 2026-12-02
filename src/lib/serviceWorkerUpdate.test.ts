import { describe, expect, it } from "bun:test";
import { applyServiceWorkerUpdate } from "./serviceWorkerUpdate";

class FakeServiceWorkerContainer {
  private listeners = new Set<() => void>();
  registration: ServiceWorkerRegistration | undefined;

  addEventListener(_type: string, listener: () => void) {
    this.listeners.add(listener);
  }

  removeEventListener(_type: string, listener: () => void) {
    this.listeners.delete(listener);
  }

  emitControllerChange() {
    for (const listener of this.listeners) listener();
  }

  async getRegistration() {
    return this.registration;
  }

  async getRegistrations() {
    return this.registration ? [this.registration] : [];
  }

  get listenerCount() {
    return this.listeners.size;
  }
}

function fakeRegistration(waiting?: Partial<ServiceWorker>) {
  const state = { unregistered: 0 };
  const registration = {
    waiting: waiting ?? null,
    unregister: async () => {
      state.unregistered += 1;
      return true;
    },
  } as unknown as ServiceWorkerRegistration;
  return { registration, state };
}

describe("atualização do service worker", () => {
  it("recarrega diretamente quando não existe uma versão aguardando", async () => {
    const container = new FakeServiceWorkerContainer();
    const { registration, state } = fakeRegistration();
    container.registration = registration;
    let reloads = 0;

    const result = await applyServiceWorkerUpdate({
      serviceWorker: container as unknown as ServiceWorkerContainer,
      reload: () => { reloads += 1; },
    });

    expect(result).toBe("reloaded");
    expect(reloads).toBe(1);
    expect(state.unregistered).toBe(0);
  });

  it("recarrega quando o navegador não consegue ler o registro atual", async () => {
    const container = new FakeServiceWorkerContainer();
    container.getRegistration = async () => { throw new Error("registro indisponível"); };
    let reloads = 0;

    const result = await applyServiceWorkerUpdate({
      serviceWorker: container as unknown as ServiceWorkerContainer,
      reload: () => { reloads += 1; },
    });

    expect(result).toBe("reloaded");
    expect(reloads).toBe(1);
  });

  it("ativa a versão aguardando, recarrega e remove o listener temporário", async () => {
    const container = new FakeServiceWorkerContainer();
    const messages: unknown[] = [];
    const waiting = {
      postMessage: (message: unknown) => {
        messages.push(message);
        queueMicrotask(() => container.emitControllerChange());
      },
    };
    const { registration, state } = fakeRegistration(waiting);
    container.registration = registration;
    let reloads = 0;

    const result = await applyServiceWorkerUpdate({
      serviceWorker: container as unknown as ServiceWorkerContainer,
      reload: () => { reloads += 1; },
      timeoutMs: 100,
    });

    expect(result).toBe("activated");
    expect(messages).toEqual([{ type: "SKIP_WAITING" }]);
    expect(reloads).toBe(1);
    expect(state.unregistered).toBe(0);
    expect(container.listenerCount).toBe(0);
  });

  it("remove o registro e os arquivos em cache quando a ativação não responde", async () => {
    const container = new FakeServiceWorkerContainer();
    const { registration, state } = fakeRegistration({ postMessage: () => {} });
    container.registration = registration;
    const deleted: string[] = [];
    const cacheStorage = {
      keys: async () => ["workbox-precache", "html-cache"],
      delete: async (key: string) => { deleted.push(key); return true; },
    } as CacheStorage;
    let reloads = 0;

    const result = await applyServiceWorkerUpdate({
      serviceWorker: container as unknown as ServiceWorkerContainer,
      cacheStorage,
      reload: () => { reloads += 1; },
      timeoutMs: 5,
    });

    expect(result).toBe("reset");
    expect(state.unregistered).toBe(1);
    expect(deleted).toEqual(["workbox-precache", "html-cache"]);
    expect(reloads).toBe(1);
    expect(container.listenerCount).toBe(0);
  });

  it("também se recupera quando o worker antigo recusa a mensagem de ativação", async () => {
    const container = new FakeServiceWorkerContainer();
    const { registration, state } = fakeRegistration({
      postMessage: () => { throw new Error("worker antigo"); },
    });
    container.registration = registration;
    let reloads = 0;

    const result = await applyServiceWorkerUpdate({
      serviceWorker: container as unknown as ServiceWorkerContainer,
      reload: () => { reloads += 1; },
      timeoutMs: 100,
    });

    expect(result).toBe("reset");
    expect(state.unregistered).toBe(1);
    expect(reloads).toBe(1);
    expect(container.listenerCount).toBe(0);
  });
});
