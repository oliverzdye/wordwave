import { fixture } from "./lexicon";

export const providedBook = {
  id: "fltrp-provided-2024-3a",
  seriesId: "fltrp-provided-2024",
  grade: 3 as const,
  volume: "upper" as const,
  title: "三年级上册",
  edition: "2024新版（原表标注）",
  isbn: null,
  readiness: "verified" as const,
  contentVersion: "2026-10-22.1",
  lexiconUrl: "/lexicons/fltrp-provided-2024-3a.json",
  sourceUrls: [],
  sourceDocument: {
    name: "外研社小学英语单词表.docx",
    sha256: "a".repeat(64),
  },
};

export const providedLexicon = {
  ...fixture,
  id: "provided:fltrp-2024-3a",
  origin: "provided",
  contentVersion: providedBook.contentVersion,
  book: providedBook,
  entries: fixture.entries.map((entry) => ({
    ...entry,
    id: entry.id.replace("custom:daily", "provided:fltrp-2024-3a"),
    bookId: providedBook.id,
    audit: "verified",
    source: { url: "document:sha256:" + "a".repeat(64), page: "段落 4" },
  })),
};
