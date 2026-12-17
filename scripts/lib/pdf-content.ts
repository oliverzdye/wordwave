import type { Book, Entry, Lexicon } from "../../src/content/types";
import { parseLexicon } from "../../src/content/schema";

export interface PdfEntry {
  english: string;
  chinese: string;
  phonetic: string;
  partOfSpeech: string;
  acceptedAnswers: string[];
  page: number;
}

export interface PdfBook {
  bookId: string;
  grade: 3 | 4 | 5 | 6;
  volume: "upper" | "lower";
  title: string;
  units: { id: string; title: string; entries: PdfEntry[] }[];
}

export interface PdfVolume {
  name: string;
  sha256: string;
  books: PdfBook[];
}

export interface PdfSource {
  name: string;
  importedOn: string;
  volumes: Record<"upper" | "lower", PdfVolume>;
}

function matchKey(english: string) {
  return english
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/sb\/sth|one's|your/g, "")
    .replace(/\b(sb|sth)\b/g, "")
    .replace(/[^a-z0-9']/g, "");
}

function properNoun(english: string) {
  return /^(I|Ms|OK|PE|TV|DVD|CD-ROM|UN|ID|Chinese|English|French|Japanese|British|Beijing|London|Sydney|New York|Beijing Opera|Chinatown|National Day|Flag Day|Christmas|Thanksgiving|the UK|the US|the Great Wall|the Lantern Festival|the Dragon Boat Festival|the Mid-Autumn Festival|the Spring Festival|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December|Australian)$/.test(
    english,
  );
}

// Keep the IDs of words that already exist so stored attempts, review state,
// and mistake records still point at the same word after the list is replaced.
export function convertPdfDocument(
  source: PdfSource,
  previous: Lexicon[],
  catalog: Book[],
): Lexicon[] {
  const lexicons: Lexicon[] = [];
  for (const volume of Object.values(source.volumes)) {
    for (const sourceBook of volume.books) {
      const book = catalog.find((b) => b.id === sourceBook.bookId);
      const old = previous.find((l) => l.book?.id === sourceBook.bookId);
      if (!book || !old)
        throw new Error(`${sourceBook.title}：找不到线上旧词表，无法保留学习进度`);
      const contentVersion = `${source.importedOn}.1`;
      const nextBook: Book = {
        ...book,
        contentVersion,
        readiness: "verified",
        sourceDocument: { name: volume.name, sha256: volume.sha256 },
      };
      const index = new Map<string, Entry[]>();
      for (const entry of old.entries) {
        const key = matchKey(entry.english);
        const group = index.get(key) ?? [];
        group.push(entry);
        index.set(key, group);
      }
      const used = new Set<string>();
      const lexicon: Lexicon = {
        schemaVersion: 1,
        id: old.id,
        origin: "provided",
        contentVersion,
        title: old.title,
        book: nextBook,
        units: sourceBook.units.map((unit, i) => ({
          id: unit.id,
          title: unit.title,
          order: i + 1,
        })),
        entries: [],
      };
      for (const sourceUnit of sourceBook.units) {
        const seen = new Set<string>();
        const unique = sourceUnit.entries.filter((entry) => {
          const key = entry.english.toLowerCase();
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        unique.forEach((incoming, i) => {
          const candidates = (index.get(matchKey(incoming.english)) ?? []).filter(
            (entry) => !used.has(entry.id),
          );
          const matched =
            candidates.find((entry) => entry.unitId === sourceUnit.id) ??
            candidates[0];
          if (matched) used.add(matched.id);
          const order = i + 1;
          lexicon.entries.push({
            id:
              matched?.id ??
              `${lexicon.id}:pdf-20261115:${sourceUnit.id}:${String(order).padStart(3, "0")}`,
            bookId: nextBook.id,
            unitId: sourceUnit.id,
            order,
            english: matched?.english ?? incoming.english,
            chinese: matched?.chinese ?? incoming.chinese,
            phonetic: incoming.phonetic,
            partOfSpeech: incoming.partOfSpeech,
            acceptedAnswers: [
              ...new Set([
                ...(matched?.acceptedAnswers ?? []),
                ...incoming.acceptedAnswers,
              ]),
            ],
            casePolicy:
              matched?.casePolicy ??
              (/[A-Z]/.test(incoming.english) ? "exact" : "insensitive"),
            kind:
              matched?.kind ??
              (properNoun(incoming.english)
                ? "properNoun"
                : incoming.english.includes(" ")
                  ? "phrase"
                  : "word"),
            source: {
              url: `document:sha256:${volume.sha256}`,
              page: `第 ${incoming.page} 页`,
            },
            audit: "verified",
          });
        });
      }
      lexicons.push(parseLexicon(lexicon));
    }
  }
  return lexicons;
}
