import { afterEach, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openSelectedUnits, pickLibrary } from "./helpers";
import App from "../../src/app/App";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import { createPlan } from "../../src/learning/plans";
import { fixture } from "../fixtures/lexicon";
import type { Book } from "../../src/content/types";
import { attempt, feedback } from "../fixtures/progress";
import { addDays, localDate } from "../../src/learning/review";

const book3: Book = {
  id: "book-3",
  seriesId: "series",
  grade: 3,
  volume: "upper",
  title: "三年级上册",
  edition: "测试版",
  isbn: null,
  readiness: "verified",
  contentVersion: "v1",
  lexiconUrl: "/lexicons/book-3.json",
  sourceUrls: ["https://example.com/3"],
  sourceDocument: { name: "test.docx", sha256: "a".repeat(64) },
};
const book6: Book = {
  ...book3,
  id: "book-6",
  grade: 6,
  title: "六年级上册",
  lexiconUrl: "/lexicons/book-6.json",
  sourceUrls: ["https://example.com/6"],
  sourceDocument: { name: "test.docx", sha256: "a".repeat(64) },
};
const lexicon3 = parseLexicon({
  ...fixture,
  id: "provided:book-3",
  origin: "provided",
  contentVersion: book3.contentVersion,
  book: book3,
  entries: fixture.entries.map((entry) => ({
    ...entry,
    id: entry.id.replace("custom:daily", "provided:book-3"),
    bookId: book3.id,
    audit: "verified",
    source: { url: "document:sha256:" + "a".repeat(64), page: "1" },
  })),
});
const lexicon6 = parseLexicon({
  ...lexicon3,
  id: "provided:book-6",
  book: book6,
  units: [...lexicon3.units, { id: "u2", title: "第二单元", order: 2 }],
  entries: lexicon3.entries.map((entry) => ({
    ...entry,
    id: entry.id.replace("provided:book-3", "provided:book-6"),
    bookId: book6.id,
  })),
});

afterEach(() => vi.unstubAllGlobals());

it.each([false, true])(
  "重新选择单元后从未练词开始，即使旧词已到期或今日目标已完成（%s）",
  async (goalCompleted) => {
    location.hash = "#progress";
    const repo = await openRepository(crypto.randomUUID());
    const lexicon = parseLexicon({
      ...fixture,
      units: [...fixture.units, { id: "u2", title: "第二单元", order: 2 }],
      entries: [
        ...fixture.entries,
        {
          ...fixture.entries[0],
          id: "custom:daily:cat",
          unitId: "u2",
          english: "cat",
          chinese: "猫",
        },
      ],
    });
    await repo.importLexicon(lexicon);
    await repo.patchPreferences({
      selectedBookId: lexicon.id,
      selectedUnitId: "u2",
      dailyGoal: 5,
    });
    const old = {
      ...attempt,
      localDate: addDays(localDate(), -2),
    };
    await repo.saveAttempt(old, {
      ...feedback,
      answers: [old],
      index: 1,
      phase: "finished",
    });
    if (goalCompleted) {
      for (let i = 0; i < 5; i++) {
        const done = {
          ...attempt,
          id: `done-${i}:0`,
          sessionId: `done-${i}`,
          entryId: `other:word-${i}`,
          lexiconId: "other",
          localDate: localDate(),
          answeredAt: new Date().toISOString(),
        };
        await repo.saveAttempt(done, {
          ...feedback,
          id: done.sessionId,
          lexiconId: done.lexiconId,
          queue: [done.entryId],
          answers: [done],
          index: 1,
          phase: "finished",
        });
      }
    }
    const view = render(<App repository={repo} catalog={[]} />);
    const user = userEvent.setup();
    await pickLibrary(user, "我的生活词表", "身边的小事");
    await openSelectedUnits(user);
    await user.click(screen.getByRole("button", { name: "身边的小事" }));
    await user.click(screen.getByRole("button", { name: "开始练习" }));
    await screen.findByRole("heading", { name: "朋友" });
    await user.type(screen.getByLabelText("输入英文"), "friend");
    await user.click(screen.getByRole("button", { name: "检查拼写" }));
    await screen.findByRole("button", { name: "下一词" });

    // Reopen the app against persisted records, then choose the same unit again.
    view.unmount();
    location.hash = "#progress";
    render(<App repository={repo} catalog={[]} />);
    await pickLibrary(user, "我的生活词表", "身边的小事");
    await openSelectedUnits(user);
    await user.click(screen.getByRole("button", { name: "第二单元" }));
    await user.click(screen.getByRole("button", { name: "身边的小事" }));
    await user.click(screen.getByRole("button", { name: "开始练习" }));
    await screen.findByRole("heading", { name: "高兴的" });
    const data = await repo.read();
    expect(
      data.sessions.find((s) => s.id === data.preferences.activeSessionId)
        ?.queue,
    ).toEqual(["custom:daily:happy"]);
    expect(data.attempts).toContainEqual(
      expect.objectContaining({ id: old.id }),
    );
  },
);

it("从六年级教材开始练习时不会接着三年级未完成会话", async () => {
  location.hash = "#progress";
  const repo = await openRepository(crypto.randomUUID());
  const old = createPlan(
    [{ lexicon: lexicon3, entries: lexicon3.entries }],
    (await repo.read()).preferences,
    { kind: "course", title: "三年级旧练习" },
  );
  await repo.savePlan(old.plan, old.sessions, [lexicon3]);
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      return Promise.resolve(
        new Response(
          JSON.stringify(url.includes("book-6") ? lexicon6 : lexicon3),
        ),
      );
    }),
  );
  render(<App repository={repo} catalog={[book3, book6]} />);
  const user = userEvent.setup();
  await pickLibrary(user, "六年级上册", lexicon6.units[0].title);
  await openSelectedUnits(user);
  await user.click(await screen.findByRole("button", { name: "开始练习" }));
  await screen.findByLabelText("输入英文");
  const data = await repo.read();
  expect(
    data.sessions.find((s) => s.id === data.preferences.activeSessionId)
      ?.lexiconId,
  ).toBe(lexicon6.id);
});

it("从六年级开始练习时不会混入三年级的到期复习词", async () => {
  location.hash = "#progress";
  const repo = await openRepository(crypto.randomUUID());
  const { attempt, feedback } = await import("../fixtures/progress");
  const { localDate, addDays } = await import("../../src/learning/review");
  const old = {
    ...attempt,
    lexiconId: lexicon3.id,
    entryId: lexicon3.entries[0].id,
    contentVersion: lexicon3.contentVersion,
    localDate: addDays(localDate(), -1),
  };
  await repo.saveAttempt(old, {
    ...feedback,
    lexiconId: lexicon3.id,
    contentVersion: lexicon3.contentVersion,
    queue: [old.entryId],
    answers: [old],
    index: 1,
    phase: "finished",
  });
  vi.stubGlobal(
    "fetch",
    vi.fn((input: RequestInfo | URL) => {
      const url = String(input);
      return Promise.resolve(
        new Response(
          JSON.stringify(url.includes("book-6") ? lexicon6 : lexicon3),
        ),
      );
    }),
  );
  render(<App repository={repo} catalog={[book3, book6]} />);
  const user = userEvent.setup();
  await pickLibrary(user, "六年级上册", lexicon6.units[0].title);
  await openSelectedUnits(user);
  await user.click(await screen.findByRole("button", { name: "开始练习" }));
  await screen.findByLabelText("输入英文");
  const data = await repo.read();
  expect(
    data.sessions.find((s) => s.id === data.preferences.activeSessionId)
      ?.lexiconId,
  ).toBe(lexicon6.id);
  expect(
    data.sessions.find((s) => s.id === data.preferences.activeSessionId)?.queue,
  ).not.toContain(old.entryId);
});

it("旧快照按教材 book id 保存时，打开教材仍保留已选的非首单元", async () => {
  location.hash = "#progress";
  const repo = await openRepository(crypto.randomUUID());
  await repo.patchPreferences({
    selectedBookId: book6.id,
    selectedUnitId: "u2",
    selectedGrade: 6,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(JSON.stringify(lexicon6)))),
  );
  render(<App repository={repo} catalog={[book3, book6]} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("link", { name: /^刷词$/ }));
  await user.click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await user.click(await screen.findByRole("button", { name: "六年级上册" }));
  expect(await screen.findByRole("button", { name: "第二单元" })).toHaveAttribute("aria-current", "true");
});

it("教材开始练习会排入整个单元，不受旧每日词数影响", async () => {
  location.hash = "#progress";
  const repo = await openRepository(crypto.randomUUID());
  const lexicon = parseLexicon({
    ...fixture,
    entries: Array.from({ length: 20 }, (_, i) => ({
      ...fixture.entries[0],
      id: `custom:daily:word-${i}`,
    })),
  });
  await repo.importLexicon(lexicon);
  await repo.patchPreferences({ dailyGoal: 5 });
  render(<App repository={repo} catalog={[]} />);
  const user = userEvent.setup();
  await pickLibrary(user, "我的生活词表");
  await openSelectedUnits(user);
  await user.click(screen.getByRole("button", { name: "开始练习" }));
  await screen.findByLabelText("输入英文");
  const data = await repo.read();
  const plan = data.plans.find((p) => p.id === data.preferences.activePlanId)!;
  expect(
    data.sessions
      .filter((s) => plan.roundIds.includes(s.id))
      .flatMap((s) => s.queue),
  ).toHaveLength(20);
  await user.click(screen.getByRole("button", { name: "稍后继续" }));
  expect(await screen.findByText(/今天已练/)).toHaveTextContent(
    "今天已练 0 / 5 个词",
  );
  expect(
    screen.getByRole("progressbar", { name: "今天的练习进度" }),
  ).toBeInTheDocument();
});
