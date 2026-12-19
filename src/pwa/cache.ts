import type { Book, Lexicon } from "../content/types";
import { loadLexicon } from "../content/catalog";
const cacheName = "wordtide-verified-lexicons-v1";
export async function readCachedLexicon(
  book: Book,
): Promise<Response | undefined> {
  if (import.meta.env.MODE === "ios" || !("caches" in globalThis) || !book.lexiconUrl) return;
  return (await caches.open(cacheName)).match(book.lexiconUrl);
}
export async function storeVerifiedLexicon(
  book: Book,
  data: Lexicon,
): Promise<void> {
  if (import.meta.env.MODE === "ios" || !("caches" in globalThis) || !book.lexiconUrl) return;
  await (
    await caches.open(cacheName)
  ).put(
    book.lexiconUrl,
    new Response(JSON.stringify(data), {
      headers: { "Content-Type": "application/json" },
    }),
  );
}
export async function cacheLexicon(book: Book): Promise<void> {
  const data = await loadLexicon(book);
  await storeVerifiedLexicon(book, data);
}
export async function hasCachedLexicon(book: Book): Promise<boolean> {
  return !!(await readCachedLexicon(book));
}
