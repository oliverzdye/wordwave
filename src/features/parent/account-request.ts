// Preserve cancellation and time limits on WebViews without AbortSignal.any/timeout.
export function checkCancelled(signal?: AbortSignal | null) {
  if (signal?.aborted)
    throw signal.reason ?? new DOMException("Cancelled", "AbortError");
}

export async function accountRequest(url: URL | string, init: RequestInit) {
  const parent = init.signal;
  checkCancelled(parent);
  const controller = new AbortController();
  const abort = () => controller.abort();
  parent?.addEventListener("abort", abort, { once: true });
  const timer = setTimeout(abort, 12_000);
  try {
    const response = await fetch(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    });
    const data: unknown = response.ok
      ? await response.json().catch(() => null)
      : null;
    checkCancelled(controller.signal);
    return { response, data };
  } finally {
    clearTimeout(timer);
    parent?.removeEventListener("abort", abort);
  }
}
