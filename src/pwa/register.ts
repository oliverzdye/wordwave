import {
  isFullscreen,
  isProfileDataRoute,
  normalizeRoute,
} from "../app/routes";

/**
 * 自动更新只在「可以安全刷新」的页面生效：全屏练习、刷词、探索，
 * 以及带表单的词表与备份页面都不刷新，避免丢掉正在输入的内容。
 */
export function canApplyUpdate(route: string, durable = true) {
  if (!durable) return false;
  const target = normalizeRoute(route);
  return !isFullscreen(target) && !isProfileDataRoute(target);
}
export function reloadPage() {
  location.reload();
}

/** Install/activate in the background. Notify only after a new controller exists. */
export async function registerPwa(
  onUpdateReady: () => void,
): Promise<{ dispose: () => void }> {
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
  const check = () => {
    if (!disposed && navigator.onLine && document.visibilityState !== "hidden")
      void registration?.update().catch(() => {});
  };
  const dispose = () => {
    disposed = true;
    container.removeEventListener("controllerchange", changed);
    registration?.removeEventListener("updatefound", watch);
    for (const [worker, listener] of workers)
      worker.removeEventListener("statechange", listener);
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
