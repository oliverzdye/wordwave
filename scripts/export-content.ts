import { mkdir, readFile, writeFile } from "node:fs/promises";
import { parseLexicon } from "../src/content/schema";
import type { Book } from "../src/content/types";
const books: Book[] = JSON.parse(
  await readFile("public/lexicons/catalog.json", "utf8"),
);
await mkdir("docs/content", { recursive: true });
const csv = (s: string) =>
  '"' + (/^[=+@\-\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""') + '"';
for (const book of books.filter(
  (b) => b.readiness === "verified" && b.lexiconUrl,
)) {
  const data = parseLexicon(
    JSON.parse(await readFile("public" + book.lexiconUrl, "utf8")),
  );
  const rows = [
    [
      "ID",
      "册次",
      "单元",
      "英文",
      "中文",
      "类别",
      "可接受变体",
      "大小写",
      "来源",
      "原文定位",
      "审核状态",
    ],
    ...data.entries.map((e) => [
      e.id,
      book.title,
      data.units.find((u) => u.id === e.unitId)!.title,
      e.english,
      e.chinese,
      e.kind,
      e.acceptedAnswers.join(" / "),
      e.casePolicy,
      e.source.url,
      e.source.page ?? "",
      e.audit,
    ]),
  ];
  await writeFile(
    `docs/content/${book.id}.csv`,
    "\uFEFF" + rows.map((r) => r.map(csv).join(",")).join("\r\n"),
  );
}
console.log("已导出全部已核验词库；准备中的册次不生成虚假词表。");
