import { requestTimeout } from "../../app/request-timeout";

export function feedEndpoint(path: "/api/explore" | "/api/word-example") {
  const mode = import.meta.env.MODE;
  if (mode !== "ios" && mode !== "android") return path;
  const origin = mode === "ios"
    ? import.meta.env.VITE_IOS_API_ORIGIN
    : import.meta.env.VITE_ANDROID_API_ORIGIN;

  // Only send photos to a deliberately configured HTTPS service.
  const base = new URL(origin || "");
  if (base.protocol !== "https:" || base.username || base.password)
    throw new Error("Invalid service origin");
  return base.origin + path;
}

export function canRecognizePhotos() {
  try {
    feedEndpoint("/api/explore");
    return true;
  } catch {
    return false;
  }
}

// Keep replacement and navigation cancellation on older WebViews that lack
// AbortSignal.any. The service also enforces its own recognition timeout.
export function feedSignal(signal: AbortSignal) {
  return typeof AbortSignal.any === "function"
    ? AbortSignal.any([signal, requestTimeout(60_000)])
    : signal;
}
