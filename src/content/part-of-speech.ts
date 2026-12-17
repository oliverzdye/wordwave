import type { Entry, Lexicon } from "./types";

/** 本应用主要使用中文词性标签（名词、动词、短语…），缩写（n.、v.）只在少数词库出现。 */
function isChineseLabel(value: string) {
  return /[\u4e00-\u9fff]/.test(value);
}

/**
 * 跨词库词性索引：来源词表没有提供词性时，用其他词库中同一英文词形的词性兜底。
 * 同一词形优先保留中文标签，避免同一界面混用「名词」与「n.」。
 */
export function buildPartOfSpeechIndex(
  lexicons: Lexicon[],
): Map<string, string> {
  const index = new Map<string, string>();
  for (const lexicon of lexicons)
    for (const entry of lexicon.entries) {
      const value = entry.partOfSpeech;
      if (!value) continue;
      const key = entry.english.trim().toLowerCase();
      const current = index.get(key);
      if (!current || (!isChineseLabel(current) && isChineseLabel(value)))
        index.set(key, value);
    }
  return index;
}

/** 词条自身有词性时以自身为准，否则查跨词库索引。 */
export function partOfSpeechFor(
  entry: Entry | undefined,
  index: Map<string, string>,
): string | undefined {
  if (!entry) return undefined;
  return entry.partOfSpeech ?? index.get(entry.english.trim().toLowerCase());
}
