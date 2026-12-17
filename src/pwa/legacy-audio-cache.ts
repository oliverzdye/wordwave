/** Remove only obsolete recordings; keep app caches and learning records. */
export async function cleanupLegacyAudioCaches() {
  if (!("caches" in globalThis)) return;
  try {
    for (const name of await caches.keys()) {
      if (name === "wordtide-word-audio-v1") {
        await caches.delete(name);
      } else if (name.startsWith("workbox-precache-")) {
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
          const url = new URL(request.url);
          if (
            url.origin === location.origin &&
            /^\/audio\/en-gb\/[^/]+\.m4a$/.test(url.pathname)
          )
            await cache.delete(request);
        }
      }
    }
  } catch {
    // Cache storage may be disabled; it must never block opening the workbook.
  }
}
