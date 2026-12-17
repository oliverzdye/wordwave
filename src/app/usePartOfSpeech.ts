import { useMemo } from "react";
import { useWords } from "./AppProvider";
import { buildPartOfSpeechIndex } from "../content/part-of-speech";

/**
 * 全词库词性索引，供来源缺少词性的词条兜底显示。
 * 词条自身带词性时不会被覆盖；索引只按英文词形查，不改写任何词库内容。
 */
export function usePartOfSpeechIndex() {
  const { lexicons } = useWords();
  return useMemo(() => buildPartOfSpeechIndex(lexicons), [lexicons]);
}
