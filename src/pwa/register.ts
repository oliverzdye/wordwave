import { isAccountSubpage, isFullscreen, normalizeRoute, routes } from "../app/routes";

/**
 * 自动更新只在「可以安全刷新」的页面生效：
 * 练习、探索和账号操作不刷新。刷词只允许在更新组件检查空闲和保存状态后刷新。
 */
export function canApplyUpdate(route: string, durable = true, managedFeed = false) {
  if (!durable) return false;
  const target = normalizeRoute(route);
  if (target === routes.feed) return managedFeed;
  return !isFullscreen(target) && !isAccountSubpage(target);
}
export function reloadPage() {
  location.reload();
}

/** Install/activate in the background. Notify only after a new controller exists. */
export async function registerPwa(
  onUpdateReady: () => void,
): Promise<{ dispose: () => void }> {
  if (import.meta.env.MODE === "android") return { dispose() {} };
  if (!("serviceWorker" in navigator))
    throw new Error("此浏览器暂不支持离线缓存，联网时仍可使用。");
  const container = navigator.serviceWorker;
  let controller = container.controller;
  let disposed = false;
  let registration: ServiceWorkerRegistration | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  const workers = new Map<ServiceWorker, () => void>();
  const changed = () => {
    const next = container.controller;
    if (!disposed && controller && next && next !== controller) onUpdateReady();
    controller = next;
  };
  const activateWaiting = () => {
    // Also handles an older waiting worker during transition from manual updates.
    try {
      registration?.waiting?.postMessage({ type: "SKIP_WAITING" });
    } catch {
      /* Another tab may already have activated this worker. */
    }
  };
  const watch = () => {
    const worker = registration?.installing;
    if (!worker || workers.has(worker)) return;
    const stateChanged = () => {
      if (!disposed && worker.state === "installed") activateWaiting();
    };
    workers.set(worker, stateChanged);
    worker.addEventListener("statechange", stateChanged);
    stateChanged();
  };
  // A suspended home-screen window can miss controllerchange. Ask the active
  // worker which bundle it serves before deciding to refresh this window.
  const bundle = document.querySelector<HTMLScriptElement>(
    'script[type="module"][src]',
  )?.src;
  const version = (event: MessageEvent) => {
    if (
      !disposed &&
      bundle &&
      event.source === container.controller &&
      event.data?.type === "WORDWAVE_BUNDLE" &&
      typeof event.data.src === "string" &&
      event.data.src !== bundle
    ) {
      onUpdateReady();
    }
  };
  const check = () => {
    if (
      !disposed &&
      navigator.onLine &&
      document.visibilityState !== "hidden"
    ) {
      if (bundle)
        container.controller?.postMessage({ type: "WORDWAVE_VERSION" });
      void registration?.update().catch(() => {});
    }
  };
  const dispose = () => {
    disposed = true;
    container.removeEventListener("controllerchange", changed);
    registration?.removeEventListener("updatefound", watch);
    for (const [worker, listener] of workers)
      worker.removeEventListener("statechange", listener);
    container.removeEventListener("message", version);
    removeEventListener("pageshow", check);
    removeEventListener("focus", check);
    removeEventListener("online", check);
    document.removeEventListener("visibilitychange", check);
    clearInterval(interval);
  };
  container.addEventListener("controllerchange", changed);
  try {
    registration = await container.register("/sw.js", {
      updateViaCache: "none",
    });
    registration.addEventListener("updatefound", watch);
    watch();
    activateWaiting();
    changed();
    container.addEventListener("message", version);
    addEventListener("pageshow", check);
    addEventListener("focus", check);
    addEventListener("online", check);
    document.addEventListener("visibilitychange", check);
    interval = setInterval(check, 5 * 60 * 1000);
    check();
    return { dispose };
  } catch (error) {
    dispose();
    throw error;
  }
}
