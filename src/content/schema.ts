import { z } from "zod";
const text = z.string().trim().min(1).max(300);
const id = z
  .string()
  .regex(/^[a-zA-Z0-9:_-]+$/)
  .max(180);
const bookMetadata = z
  .object({
    id,
    seriesId: id,
    title: text,
    edition: text.nullable(),
    isbn: text.nullable(),
    readiness: z.enum(["pending", "verified"]),
    contentVersion: text.nullable(),
    lexiconUrl: text.nullable(),
    sourceUrls: z.array(z.url()),
    sourceDocument: z
      .object({ name: text, sha256: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .optional(),
  })
  .strict();
export const bookSchema = z.union([
  bookMetadata.extend({
    grade: z.union([z.literal(3), z.literal(4), z.literal(5), z.literal(6)]),
    volume: z.enum(["upper", "lower"]),
    level: z.never().optional(),
  }),
  bookMetadata.extend({
    seriesId: z.enum(["polly", "polly-foreign"]),
    level: z.number().int().positive(),
    grade: z.never().optional(),
    volume: z.never().optional(),
  }),
]);
export const entrySchema = z
  .object({
    id,
    bookId: id.nullable(),
    unitId: id,
    order: z.number().int().nonnegative(),
    english: text,
    chinese: text,
    phonetic: text.optional(),
    partOfSpeech: text.optional(),
    context: text.optional(),
    contextTranslation: text.optional(),
    acceptedAnswers: z.array(text).max(20),
    casePolicy: z.enum(["insensitive", "exact"]),
    /** 远端词库附带的图片/音频，旧词表没有这两个字段。 */
    imageUrl: z.url().optional(),
    audioUrl: z.url().optional(),
    kind: z.enum(["word", "phrase", "properNoun", "play"]),
    source: z.object({ url: text, page: text.nullable() }).strict(),
    audit: z.enum(["draft", "verified"]),
  })
  .strict();
export const lexiconSchema = z
  .object({
    schemaVersion: z.literal(1),
    id,
    origin: z.enum(["official", "provided", "custom"]),
    contentVersion: text,
    title: text,
    book: bookSchema.nullable(),
    units: z
      .array(
        z
          .object({ id, title: text, order: z.number().int().nonnegative() })
          .strict(),
      )
      .min(1)
      .max(100),
    entries: z.array(entrySchema).min(1).max(10000),
  })
  .strict()
  .superRefine((value, ctx) => {
    const issue = (message: string) =>
      ctx.addIssue({ code: "custom", message });
    if (new Set(value.units.map((x) => x.id)).size !== value.units.length)
      issue("单元 ID 重复");
    if (new Set(value.entries.map((x) => x.id)).size !== value.entries.length)
      issue("词条 ID 重复");
    const unitIds = new Set(value.units.map((x) => x.id));
    if (
      value.origin === "custom" &&
      (!value.id.startsWith("custom:") || value.book !== null)
    )
      issue("自定义词库必须使用 custom: 命名空间");
    if (
      value.origin === "official" &&
      (value.id.startsWith("custom:") ||
        !value.book ||
        !value.book.edition ||
        !value.book.sourceUrls.length)
    )
      issue("官方词库需要明确版次与正式来源");
    if (
      value.origin === "provided" &&
      (!value.id.startsWith("provided:") ||
        !value.book?.edition ||
        !value.book.sourceDocument)
    )
      issue("用户提供词库需要原文件标识与原表版次");
    for (const e of value.entries) {
      if (
        !e.id.startsWith(value.id + ":") ||
        !unitIds.has(e.unitId) ||
        e.bookId !== (value.book?.id ?? null)
      )
        issue(`${e.id}：ID 或单元/教材引用无效`);
      if (
        value.origin === "official" &&
        (!e.source.page || !/^https:\/\//.test(e.source.url))
      )
        issue(`${e.id}：缺少正式来源页码`);
      if (
        value.origin === "provided" &&
        (!e.source.page ||
          e.source.url !==
            "document:sha256:" + value.book?.sourceDocument?.sha256)
      )
        issue(`${e.id}：缺少原文件段落定位或文件标识不一致`);
      if (
        (e.kind === "properNoun" ||
          /^(I|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|January|February|March|April|May|June|July|August|September|October|November|December)$/.test(
            e.english,
          )) &&
        e.casePolicy !== "exact"
      )
        issue(`${e.id}：应区分大小写`);
    }
  });
export function parseLexicon(input: unknown) {
  const result = lexiconSchema.safeParse(input);
  if (!result.success)
    throw new Error(
      "词库格式有误：" +
        result.error.issues
          .slice(0, 3)
          .map((x) => `${x.path.join(".")} ${x.message}`)
          .join("；"),
    );
  return result.data;
}
