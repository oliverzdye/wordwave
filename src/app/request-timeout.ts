/** Older WebViews may have AbortController but lack AbortSignal.timeout. */
export function requestTimeout(ms: number) {
  if (typeof AbortSignal.timeout === "function") return AbortSignal.timeout(ms);
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms);
  return controller.signal;
}
