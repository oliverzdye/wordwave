import type { Book, Entry, Lexicon } from "../../src/content/types";
import { parseLexicon } from "../../src/content/schema";

export interface SourceDocument {
  name: string;
  sha256: string;
  importedOn: string;
  paragraphs: { paragraph: number; text: string }[];
}

// This converter targets the supplied document's paragraph format. Unknown rows
// stop the import instead of disappearing from the published vocabulary.
export function convertProvidedDocument(source: SourceDocument): Lexicon[] {
  const lexicons: Lexicon[] = [];
  let current: Lexicon | undefined;
  let unit: Lexicon["units"][number] | undefined;
  for (const row of source.paragraphs) {
    const line = row.text.trim();
    if (!line) continue;
    const heading = line.match(
      /^([三四五六])年级([上下])册（(2024新版|旧版)）$/,
    );
    if (heading) {
      const grade = ({ 三: 3, 四: 4, 五: 5, 六: 6 } as const)[
        heading[1] as "三" | "四" | "五" | "六"
      ];
      const edition = heading[3] === "旧版" ? "legacy" : "2024";
      const suffix = `${edition}-${grade}${heading[2] === "上" ? "a" : "b"}`;
      const book: Book = {
        id: `fltrp-provided-${suffix}`,
        seriesId: `fltrp-provided-${edition}`,
        grade,
        volume: heading[2] === "上" ? "upper" : "lower",
        title: `${heading[1]}年级${heading[2]}册`,
        edition: heading[3] + "（原表标注）",
        isbn: null,
        readiness: "verified",
        contentVersion: source.importedOn + ".1",
        lexiconUrl: `/lexicons/fltrp-provided-${suffix}.json`,
        sourceUrls: [],
        sourceDocument: { name: source.name, sha256: source.sha256 },
      };
      if (lexicons.some((l) => l.book?.id === book.id))
        throw new Error(`段落 ${row.paragraph}：重复册次`);
      current = {
        schemaVersion: 1,
        id: `provided:fltrp-${suffix}`,
        origin: "provided",
        contentVersion: book.contentVersion!,
        title: book.title,
        book,
        units: [],
        entries: [],
      };
      lexicons.push(current);
      unit = undefined;
      continue;
    }
    if (!current && line === "外研社小学英语单词表（3-6年级整合版）") continue;
    const unitHeading = line.match(/^(Unit|Module) (\d+)(?: .+)?$/);
    if (current && (unitHeading || line === "Welcome" || line === "专有名词")) {
      unit = {
        id: unitHeading
          ? `${unitHeading[1].toLowerCase()}-${unitHeading[2]}`
          : line === "Welcome"
            ? "welcome"
            : "proper-nouns",
        title: line,
        order: current.units.length + 1,
      };
      current.units.push(unit);
      continue;
    }
    if (!current || !unit)
      throw new Error(`段落 ${row.paragraph}：词条前缺少册次或单元`);
    const parsed = parseRow(line, row.paragraph);
    const unitId = unit.id;
    const order = current.entries.filter((e) => e.unitId === unitId).length + 1;
    current.entries.push({
      id: `${current.id}:${unitId}:${String(order).padStart(3, "0")}`,
      bookId: current.book!.id,
      unitId,
      order,
      ...parsed,
      source: {
        url: `document:sha256:${source.sha256}`,
        page: `段落 ${row.paragraph}`,
      },
      audit: "verified",
    });
  }
  if (!lexicons.length) throw new Error("未找到册次段落");
  for (const lexicon of lexicons) {
    if (
      !lexicon.units.length ||
      lexicon.units.some((u) => !lexicon.entries.some((e) => e.unitId === u.id))
    )
      throw new Error(`${lexicon.title}：存在空单元`);
  }
  return lexicons.map(parseLexicon);
}

function parseRow(
  line: string,
  paragraph: number,
): Pick<
  Entry,
  "english" | "chinese" | "acceptedAnswers" | "casePolicy" | "kind"
> {
  const plain = line.replace(/\s+\/[^/]+\//g, "");
  let english: string;
  let chinese: string;
  let acceptedAnswers: string[] = [];
  const parenthetical = plain.match(/^(.*?)\s+\(([^()]*)\)\s+(.+)$/);
  const expansion = plain.match(
    /^(.*?)\s+=\s+([A-Za-z ]+)\s+(\p{Script=Han}.*)$/u,
  );
  if (parenthetical && /[a-z]/i.test(parenthetical[2])) {
    [, english, , chinese] = parenthetical;
    // Only alternatives explicitly grouped by the source are accepted. Plural
    // annotations describe another form; they are not singular-answer aliases.
    if (!parenthetical[2].startsWith("复数"))
      acceptedAnswers = parenthetical[2].split(",").map((s) => s.trim());
  } else if (expansion) {
    [, english, , chinese] = expansion;
    acceptedAnswers = [expansion[2].trim()];
  } else {
    const parts = plain.match(
      /^(.*?)\s+((?:[（(]|[A-Za-z]*\p{Script=Han}).*)$/u,
    );
    if (!parts)
      throw new Error(`段落 ${paragraph}：不能识别英文和中文：${line}`);
    [, english, chinese] = parts;
  }
  if (
    !/^[A-Za-z][A-Za-z0-9 '’.,!/?-]*$/.test(english) ||
    !/\p{Script=Han}/u.test(chinese)
  )
    throw new Error(`段落 ${paragraph}：需要人工核对词条：${line}`);
  const properNoun =
    /^(I|Ms|OK|PE|TV|DVD|CD-ROM|UN|ID|Chinese|English|French|Japanese|British|Beijing|London|Sydney|New York|Beijing Opera|Chinatown|National Day|Flag Day|Christmas|Thanksgiving|the UK|the US|the Great Wall|the Lantern Festival|the Dragon Boat Festival|the Mid-Autumn Festival|the Spring Festival|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/.test(
      english,
    );
  return {
    english,
    chinese: chinese.trim(),
    acceptedAnswers,
    casePolicy: /[A-Z]/.test(english) ? "exact" : "insensitive",
    kind: properNoun ? "properNoun" : english.includes(" ") ? "phrase" : "word",
  };
}
