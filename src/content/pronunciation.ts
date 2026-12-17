import data from "./pronunciation-data.json";

export interface Pronunciation {
  syllables: string[];
  stress: number;
  tip?: string;
}
export const pronunciations: Readonly<Record<string, Pronunciation>> = data;
export function getPronunciation(word: string): Pronunciation | undefined {
  return Object.hasOwn(pronunciations, word.toLowerCase())
    ? pronunciations[word.toLowerCase()]
    : undefined;
}
