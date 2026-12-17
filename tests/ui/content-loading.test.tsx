import { afterEach, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { openSelectedUnits } from "./helpers";
import App from "../../src/app/App";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import type { Book } from "../../src/content/types";
import pollyLevel3 from "../../public/lexicons/polly-level-3.json";
const book: Book = {
  id: "test-book",
  seriesId: "test",
  grade: 3,
  volume: "upper",
  title: "测试教材",
  edition: "测试版",
  isbn: null,
  readiness: "verified",
  contentVersion: "1",
  lexiconUrl: "/lexicons/test.json",
  sourceUrls: ["https://example.com/book"],
};
const lexicon = parseLexicon({
  ...fixture,
  id: "test-lexicon",
  origin: "official",
  book,
  entries: fixture.entries.map((e) => ({
    ...e,
    id: e.id.replace("custom:daily", "test-lexicon"),
    bookId: book.id,
    audit: "verified",
    source: { url: "https://example.com/book", page: "1" },
  })),
});
afterEach(() => {
  sessionStorage.clear();
  vi.unstubAllGlobals();
});
it("损坏的教材响应只显示重试提示，不展示字段、版本和内部校验错误", async () => {
  location.hash = "#mode/feed";
  vi.stubGlobal(
    "fetch",
    async () => new Response(JSON.stringify({ unexpected: "payload" })),
  );
  render(
    <App
      repository={await openRepository(crypto.randomUUID())}
      catalog={[book]}
    />,
  );
  await userEvent.setup().click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await screen.findByText("词表暂时打不开，请联网后重试。");
  expect(screen.getByRole("button", { name: book.title })).toBeEnabled();
  expect(
    screen.queryByText(/schemaVersion|Invalid|Unrecognized/),
  ).not.toBeInTheDocument();
});
it("已核验教材加载失败显示原因，重试后可打开", async () => {
  location.hash = "#mode/feed";
  const fetcher = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(new Response(JSON.stringify(lexicon)));
  vi.stubGlobal("fetch", fetcher);
  render(
    <App
      repository={await openRepository(crypto.randomUUID())}
      catalog={[book]}
    />,
  );
  await userEvent.setup().click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await screen.findByText("请先联网打开这本词表，再开始练习。");
  expect(screen.queryByText("词表正在核验")).not.toBeInTheDocument();
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: book.title }));
  await screen.findByText("校内同步 · 3 个词");
});
it("离线缓存写入失败仍可在线练习，显示未离线保存", async () => {
  location.hash = "#mode/feed";
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(JSON.stringify(lexicon))),
  );
  vi.stubGlobal("caches", {
    open: vi.fn().mockRejectedValue(new Error("quota")),
  });
  render(
    <App
      repository={await openRepository(crypto.randomUUID())}
      catalog={[book]}
    />,
  );
  await userEvent.setup().click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await screen.findByText("校内同步 · 3 个词");
  expect(await screen.findByText(/这本词表暂时无法离线使用/)).toBeInTheDocument();
});
it("一本教材加载缓慢不会阻塞本地首页和个人中心", async () => {
  location.hash = "#today";
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
  render(
    <App
      repository={await openRepository(crypto.randomUUID())}
      catalog={[book]}
    />,
  );
  expect(
    await screen.findByRole("heading", { name: "今天的练习" }),
  ).toBeVisible();
  await userEvent.setup().click(screen.getByRole("link", { name: "我的" }));
  expect(
    await screen.findByRole("heading", { name: /^我的$/ }),
  ).toBeVisible();
});
it("刷新前还未完成写入的教材选择会先恢复到本地记录", async () => {
  location.hash = "#progress";
  const { writeSelectionDraft } =
    await import("../../src/storage/selection-draft");
  writeSelectionDraft({ selectedGrade: 6 });
  const repo = await openRepository(crypto.randomUUID());
  render(<App repository={repo} catalog={[]} />);
  await screen.findByRole("heading", { name: /^我的$/ });
  expect((await repo.read()).preferences.selectedGrade).toBe(6);
});
it("慢网下使用已保存且版本匹配的教材安排到期复习，不跳过它排新词", async () => {
  location.hash = "#today";
  const { providedBook, providedLexicon } =
    await import("../fixtures/provided");
  const { attempt, feedback } = await import("../fixtures/progress");
  const { localDate, addDays } = await import("../../src/learning/review");
  const course = parseLexicon({ ...providedLexicon, title: "昨天的教材" });
  const repo = await openRepository(crypto.randomUUID());
  await repo.importLexicon(parseLexicon(fixture));
  const a = {
    ...attempt,
    lexiconId: course.id,
    entryId: course.entries[0].id,
    contentVersion: course.contentVersion,
    localDate: addDays(localDate(), -1),
  };
  const s = {
    ...feedback,
    lexiconId: course.id,
    contentVersion: course.contentVersion,
    queue: [a.entryId],
    answers: [a],
    index: 1,
    phase: "finished" as const,
  };
  await repo.saveAttempt(a, s);
  await repo.savePlan(
    {
      id: "yesterday",
      title: "昨天",
      kind: "course",
      createdDate: a.localDate,
      roundIds: [s.id],
    },
    (await repo.read()).sessions,
    [course],
  );
  await repo.patchPreferences({
    selectedBookId: course.id,
    selectedUnitId: course.units[0].id,
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => new Promise(() => {})),
  );
  render(<App repository={repo} catalog={[providedBook]} />);
  await screen.findByRole("heading", { name: "先复习 1 个，再练 2 个新词" });
  await userEvent
    .setup()
    .click(screen.getByRole("button", { name: "开始今天的练习" }));
  await screen.findByLabelText("输入英文");
  expect(screen.getByText("昨天的教材")).toBeVisible();
  const data = await repo.read();
  expect(
    data.sessions.find((s) => s.id === data.preferences.activeSessionId)
      ?.lexiconId,
  ).toBe(course.id);
});

it("Polly 词表可从教材目录找到，并按照片上的单元范围开始练习", async () => {
  location.hash = "#mode/feed";
  const polly = parseLexicon(pollyLevel3);
  vi.stubGlobal("fetch", async (url: string) =>
    Response.json(
      url === "/lexicons/catalog.json"
        ? [book, polly.book]
        : url === polly.book?.lexiconUrl
          ? polly
          : lexicon,
    ),
  );
  render(<App repository={await openRepository(crypto.randomUUID())} />);
  const user = userEvent.setup();
  await user.click(await screen.findByRole("button", { name: "更换词库或单元" }));
  await user.click(screen.getByRole("button", { name: /^Polly$/ }));
  await screen.findByText("Polly 小班 · 152 个词");
  await user.click(screen.getByRole("button", { name: "Level 3" }));
  await user.click(screen.getByRole("button", { name: "Unit 9–12" }));
  await openSelectedUnits(user);
  await user.click(screen.getByRole("button", { name: "开始练习" }));
  expect(
    await screen.findByRole("heading", { name: "宇宙飞船" }),
  ).toBeVisible();
});
