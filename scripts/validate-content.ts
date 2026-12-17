import { readFile } from "node:fs/promises";
import { z } from "zod";
import { bookSchema, parseLexicon } from "../src/content/schema";
const books = z
  .array(bookSchema)
  .parse(JSON.parse(await readFile("public/lexicons/catalog.json", "utf8")));
if (books.filter((book) => book.grade !== undefined).length !== 8)
  throw new Error("需要八册小学教材");
if (new Set(books.map((book) => book.id)).size !== books.length)
  throw new Error("书目 ID 重复");
for (const book of books.filter((x) => x.readiness === "verified")) {
  if (
    !book.lexiconUrl?.startsWith("/lexicons/") ||
    book.lexiconUrl.includes("..")
  )
    throw new Error("词库路径错误");
  const data = parseLexicon(
    JSON.parse(await readFile("public" + book.lexiconUrl, "utf8")),
  );
  if (
    data.book?.id !== book.id ||
    data.contentVersion !== book.contentVersion ||
    data.entries.some((x) => x.audit !== "verified")
  )
    throw new Error("审核未完成或书目版本不一致");
}
console.log(
  `书目 ${books.length} 册；可用 ${books.filter((x) => x.readiness === "verified").length} 册。词库审核与代码校验分别验收。`,
);
