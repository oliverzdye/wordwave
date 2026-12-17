import { afterEach, describe, it, expect, vi } from "vitest";
import { parseLexicon } from "../../src/content/schema";
import { loadLexicon } from "../../src/content/catalog";
import { fixture } from "../fixtures/lexicon";
import { providedBook, providedLexicon } from "../fixtures/provided";
afterEach(() => vi.unstubAllGlobals());
describe("词库入口验证", () => {
  it("接受自定义词库，不冒充官方", () => {
    expect(parseLexicon(fixture).origin).toBe("custom");
  });
  it.each([
    "id",
    "chinese",
    "english",
    "unitId",
    "casePolicy",
    "source",
  ] as const)("拒绝错误字段 %s", (field) => {
    const input = structuredClone(fixture);
    if (field === "id") input.entries[1].id = input.entries[0].id;
    else if (field === "source") input.entries[0].source.url = "";
    else input.entries[0][field] = "";
    expect(() => parseLexicon(input)).toThrow();
  });
  it("拒绝官方来源缺失与自定义冒用命名空间", () => {
    expect(() => parseLexicon({ ...fixture, origin: "official" })).toThrow();
    expect(() => parseLexicon({ ...fixture, id: "official:3a" })).toThrow();
  });
  it("准备中的书禁止加载练习", async () => {
    await expect(
      loadLexicon({ readiness: "pending" } as never),
    ).rejects.toThrow("准备中");
  });
  it("按用户文件导入的教材可以加载，保留文档来源而非冒充官方来源", async () => {
    vi.stubGlobal(
      "fetch",
      async () => new Response(JSON.stringify(providedLexicon)),
    );
    const data = await loadLexicon(providedBook);
    expect(data.origin).toBe("provided");
    expect(data.entries[0].english).toBe("apple");
    expect(data.book?.sourceUrls).toEqual([]);
  });
  it("用户提供词库必须能追溯到同一份原始文档和具体段落", () => {
    expect(() => parseLexicon(providedLexicon)).not.toThrow();
    const wrongDocument = structuredClone(providedLexicon);
    wrongDocument.entries[0].source.url = "document:sha256:" + "b".repeat(64);
    expect(() => parseLexicon(wrongDocument)).toThrow();
    const noLocator = structuredClone(providedLexicon);
    noLocator.entries[0].source.page = "";
    expect(() => parseLexicon(noLocator)).toThrow();
    expect(() =>
      parseLexicon({ ...providedLexicon, origin: "official" }),
    ).toThrow();
  });
});
