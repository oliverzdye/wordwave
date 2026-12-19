import { z } from "zod";
import { readCachedLexicon, storeVerifiedLexicon } from "../pwa/cache";
import { bookSchema, parseLexicon } from "./schema";
import type { Book, Lexicon } from "./types";
import { UserMessageError } from "../app/messages";
import { requestTimeout } from "../app/request-timeout";
export async function loadCatalog(): Promise<Book[]> {
  const response = await fetch("/lexicons/catalog.json", {
    signal: requestTimeout(10000),
  });
  if (!response.ok)
    throw new UserMessageError("教材暂时打不开，请联网后重试。");
  return z.array(bookSchema).parse(await response.json());
}
export async function loadLexicon(
  book: Book,
  onWarning?: (message: string) => void,
): Promise<Lexicon> {
  if (book.readiness !== "verified" || !book.lexiconUrl || !book.contentVersion)
    throw new UserMessageError("这本词表还在准备中。");
  function validated(value: unknown) {
    const data = parseLexicon(value);
    if (
      (data.origin !== "official" && data.origin !== "provided") ||
      data.book?.id !== book.id ||
      data.contentVersion !== book.contentVersion ||
      data.entries.some((x) => x.audit !== "verified")
    )
      throw new UserMessageError("词表暂时打不开，请联网后重试。");
    return data;
  }
  try {
    const cached = await readCachedLexicon(book);
    if (cached) return validated(await cached.json());
  } catch {
    /* A stale or damaged cached edition must not prevent a network retry. */
  }
  let response: Response | undefined;
  try {
    response = await fetch(book.lexiconUrl, {
      signal: requestTimeout(10000),
    });
    if (!response.ok) response = undefined;
  } catch {
    /* Show a recoverable, parent-readable error below. */
  }
  if (!response)
    throw new UserMessageError("请先联网打开这本词表，再开始练习。");
  const data = validated(await response.json());
  try {
    await storeVerifiedLexicon(book, data);
  } catch {
    onWarning?.("这本词表暂时无法离线使用，请保持联网练习。");
  }
  return data;
}
