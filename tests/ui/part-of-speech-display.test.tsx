import { expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { parseLexicon } from "../../src/content/schema";
import type { Lexicon } from "../../src/content/types";
import { createSession } from "../../src/learning/session";
import { PracticePage } from "../../src/features/practice/PracticePage";

vi.mock("../../src/app/AppProvider", () => ({ useWords: vi.fn() }));
import { useWords } from "../../src/app/AppProvider";

function lexicon(
  id: string,
  words: [english: string, pos?: string][],
): Lexicon {
  return parseLexicon({
    schemaVersion: 1,
    id,
    origin: "custom",
    contentVersion: "1",
    title: id,
    book: null,
    units: [{ id: "u1", title: "单元", order: 1 }],
    entries: words.map(([english, partOfSpeech], i) => ({
      id: `${id}:${i}`,
      bookId: null,
      unitId: "u1",
      order: i,
      english,
      chinese: "朋友",
      ...(partOfSpeech ? { partOfSpeech } : {}),
      acceptedAnswers: [],
      casePolicy: "insensitive",
      kind: "word",
      source: { url: "test.json", page: null },
      audit: "draft",
    })),
  });
}

const source = lexicon("custom:source", [["friend", "名词"]]);
const target = lexicon("custom:target", [["friend"]]);

function practiceCard(book: Lexicon) {
  const [created] = createSession(book.entries, {
    shuffle: false,
    kinds: ["word"],
  });
  return render(
    <PracticePage
      session={{
        ...created,
        lexiconId: book.id,
        contentVersion: book.contentVersion,
      }}
      lexicon={book}
      onSave={vi.fn().mockResolvedValue(undefined)}
      onExit={vi.fn()}
    />,
  );
}

it("练习卡为来源缺少词性的词条显示跨词库补齐的词性", () => {
  vi.mocked(useWords).mockReturnValue({
    lexicons: [source, target],
  } as unknown as ReturnType<typeof useWords>);
  const { container } = practiceCard(target);
  expect(container.querySelector(".practice-pos")).toHaveTextContent("名词");
});

it("练习卡保留词条自身的词性，不被其他词库覆盖", () => {
  const own = lexicon("custom:own", [["friend", "n."]]);
  vi.mocked(useWords).mockReturnValue({
    lexicons: [source, own],
  } as unknown as ReturnType<typeof useWords>);
  const { container } = practiceCard(own);
  expect(container.querySelector(".practice-pos")).toHaveTextContent("n.");
});
