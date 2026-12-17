import { expect, it } from "vitest";
import { convertProvidedDocument } from "../../scripts/lib/provided-content";
import { gradeAnswer } from "../../src/learning/answer";

function convert(lines: string[]) {
  return convertProvidedDocument({
    name: "课堂词表.docx",
    sha256: "a".repeat(64),
    importedOn: "2026-10-22",
    paragraphs: lines.map((text, i) => ({ paragraph: i + 1, text })),
  });
}

it("按原表分册分组并保留重复词在不同单元的独立归属", () => {
  const books = convert([
    "外研社小学英语单词表（3-6年级整合版）",
    "三年级上册（2024新版）",
    "Welcome",
    "hi /haɪ/ 嘿，喂，你好",
    "Unit 1",
    "friend /frend/ 朋友",
    "六年级上册（旧版）",
    "Module 8",
    "peace /piːs/ 和平",
    "Module 9",
    "peace /piːs/ 和平",
  ]);
  expect(books).toHaveLength(2);
  expect(books[0].units.map((u) => u.title)).toEqual(["Welcome", "Unit 1"]);
  expect(books[1].book?.edition).toBe("旧版（原表标注）");
  expect(books[1].entries.map((e) => e.chinese)).toEqual(["和平", "和平"]);
  expect(new Set(books[1].entries.map((e) => e.id)).size).toBe(2);
  expect(books[0].entries[0].source.page).toBe("段落 4");
});

it("音标、括号变体和缩写说明不进入中文提示，也不把复数当成单数答案", () => {
  const [book] = convert([
    "三年级上册（2024新版）",
    "Unit 1",
    "be /biː/ (am /æm/, is /ɪz/, are /ɑː(r)/) 是",
    "dad /dæd/ (father /ˈfɑːðə(r)/) 爸爸",
    "foot /fʊt/ (复数feet /fiːt/) 脚",
    "let's /lets/ = let us 让我们",
    "the UK (the United Kingdom) 英国",
    "T-shirt /ˈtiː ʃɜːt/ T恤衫",
    "because of sb/sth 因为某人/某事物",
  ]);
  expect(book.entries.map((e) => [e.english, e.chinese])).toEqual([
    ["be", "是"],
    ["dad", "爸爸"],
    ["foot", "脚"],
    ["let's", "让我们"],
    ["the UK", "英国"],
    ["T-shirt", "T恤衫"],
    ["because of sb/sth", "因为某人/某事物"],
  ]);
  expect(gradeAnswer(book.entries[1], "father")).toBe("correct");
  expect(gradeAnswer(book.entries[2], "feet")).toBe("incorrect");
  expect(gradeAnswer(book.entries[3], "let us")).toBe("correct");
  expect(gradeAnswer(book.entries[4], "the United Kingdom")).toBe("correct");
  expect(gradeAnswer(book.entries[4], "the uk")).toBe("incorrect");
});

it("长单元标题、星期与原表标点完整保留", () => {
  const [book] = convert([
    "三年级下册（2024新版）",
    "Unit 6 A great week",
    "Monday /ˈmʌndeɪ/ 星期一",
    "watch TV 看电视",
    "Merry Christmas! 圣诞快乐！",
  ]);
  expect(book.units[0].title).toBe("Unit 6 A great week");
  expect(gradeAnswer(book.entries[0], "monday")).toBe("incorrect");
  expect(book.entries[1].kind).toBe("phrase");
  expect(book.entries[2].english).toBe("Merry Christmas!");
});

it.each([
  { lines: ["三年级上册（2024新版）", "apple 苹果"] },
  { lines: ["三年级上册（2024新版）", "Unit 1", "cannot parse this row"] },
  { lines: ["三年级上册（2024新版）", "Unit 1"] },
])("遇到缺失单元、无法识别的词条或空单元时中止，不能静默漏录", ({ lines }) => {
  expect(() => convert(lines)).toThrow(/段落|空单元/);
});
