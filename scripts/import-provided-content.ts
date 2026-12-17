import { readFile, writeFile } from "node:fs/promises";
import type { Book, Lexicon } from "../src/content/types";
import { convertPdfDocument, type PdfSource } from "./lib/pdf-content";

const source: PdfSource = JSON.parse(
  await readFile("docs/content/source/2026-11-15-fltrp-pdf.json", "utf8"),
);
const catalog: Book[] = JSON.parse(
  await readFile("public/lexicons/catalog.json", "utf8"),
);
const previous: Lexicon[] = [];
for (const book of catalog.filter((book) => book.grade !== undefined))
  previous.push(
    JSON.parse(await readFile("public" + book.lexiconUrl!, "utf8")),
  );

const lexicons = convertPdfDocument(source, previous, catalog);
if (lexicons.length !== 8)
  throw new Error("原表应含上下八册，尚未写入任何词库");
const bookOrder = [
  "fltrp-provided-2024-3a",
  "fltrp-provided-2024-3b",
  "fltrp-provided-2024-4a",
  "fltrp-provided-2024-4b",
  "fltrp-provided-2024-5a",
  "fltrp-provided-2024-5b",
  "fltrp-provided-legacy-6a",
  "fltrp-provided-legacy-6b",
];

for (const lexicon of lexicons) {
  const old = previous.find((l) => l.id === lexicon.id)!;
  const oldIds = new Set(old.entries.map((entry) => entry.id));
  const kept = lexicon.entries.filter((entry) => oldIds.has(entry.id)).length;
  console.log(
    `${lexicon.title}：${lexicon.units.length} 组，${lexicon.entries.length} 词条（沿用旧词条 ID ${kept} 个）`,
  );
  await writeFile(
    "public" + lexicon.book!.lexiconUrl,
    JSON.stringify(lexicon, null, 2) + "\n",
  );
}
await writeFile(
  "public/lexicons/catalog.json",
  JSON.stringify(
    [
      ...bookOrder.map((id) => lexicons.find((l) => l.book?.id === id)!.book),
      ...catalog.filter((book) => book.grade === undefined),
    ],
    null,
    2,
  ) + "\n",
);
console.log(
  `总计 ${lexicons.reduce((sum, l) => sum + l.entries.length, 0)} 条；上册 SHA-256 ${source.volumes.upper.sha256}；下册 SHA-256 ${source.volumes.lower.sha256}`,
);
