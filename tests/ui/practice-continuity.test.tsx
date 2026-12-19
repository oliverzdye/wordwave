import { afterEach, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { begin } from "./helpers";
import { localDate } from "../../src/learning/review";
import { Celebration } from "../../src/features/rewards/Celebration";
import { SpellingInput } from "../../src/features/practice/SpellingInput";
import * as audio from "../../src/learning/word-audio";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { openRepository } from "../../src/storage/repository";
import App from "../../src/app/App";
import userEvent from "@testing-library/user-event";
import {
  canRevealAnswer,
  feedbackCopy,
} from "../../src/learning/encouragement";
import type { Attempt } from "../../src/learning/types";

afterEach(() => {
  vi.restoreAllMocks();
});

it("收起答案重拼后暂停，续练保留成功状态，并按最初结果计入每日记录", async () => {
  const { user, repo } = await begin();
  const button = (name: string) => screen.getByRole("button", { name });
  const progress = screen.getByRole("progressbar", { name: "本轮进度" });
  expect(progress).toHaveAttribute("aria-valuenow", "0");
  await user.type(screen.getByLabelText("输入英文"), "aple");
  await user.click(button("检查拼写"));
  await screen.findByText("差一点点！");
  expect(progress).toHaveAttribute("aria-valuenow", "1");
  await user.click(button("收起答案，再拼一次"));
  await user.type(screen.getByLabelText("再拼一次"), "apple");
  await user.click(button("再检查"));
  await screen.findByText("这次拼对了！");
  await user.click(button("稍后继续"));
  await user.click(await screen.findByRole("button", { name: "继续练习" }));
  expect(await screen.findByText("这次拼对了！")).toBeVisible();
  expect(screen.queryByLabelText("再拼一次")).toBeNull();
  expect((await repo.read()).attempts).toHaveLength(1);
  await user.click(button("稍后继续"));
  await user.click(await screen.findByRole("button", { name: "练习记录" }));
  const day = await screen.findByRole("row", { name: new RegExp(localDate()) });
  expect(within(day).getByText("1 次")).toBeVisible();
  expect(within(day).getByText("0 次")).toBeVisible();
});

it("课程提示与答对后的朗读都传入课程音频，答对时等待播放结束", async () => {
  const source = "https://example.org/apple.mp3";
  const lexicon = parseLexicon(fixture);
  lexicon.entries[0].audioUrl = source;
  const repo = await openRepository(crypto.randomUUID());
  await repo.importLexicon(lexicon);
  await repo.patchPreferences({
    selectedBookId: lexicon.id,
    selectedUnitId: "u1",
    dailyGoal: 1,
  });
  const play = vi.spyOn(audio, "playWord").mockResolvedValue(true);
  const user = userEvent.setup();
  window.location.hash = "#today";
  render(<App repository={repo} catalog={[]} />);
  await user.click(
    await screen.findByRole("button", { name: "开始今天的练习" }),
  );
  await user.click(await screen.findByRole("button", { name: "给我一点提示" }));
  await waitFor(() => expect(play).toHaveBeenCalledWith("apple", source));
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await waitFor(() => expect(play).toHaveBeenCalledWith("apple", source, true));
  expect(screen.getByRole("progressbar", { name: "本轮进度" })).toHaveAttribute(
    "aria-valuenow",
    "1",
  );
});

it("键盘激活字母后不丢失焦点", () => {
  render(
    <SpellingInput
      id="answer"
      label="输入英文"
      template="apple"
      value=""
      onChange={() => {}}
    />,
  );
  const letter = screen.getByRole("button", { name: "a" });
  letter.focus();
  fireEvent.click(letter, { detail: 0 });
  expect(letter).toHaveFocus();
});

it("达标和徽章同时出现时保留各自标题，离开页面后关闭", () => {
  const close = vi.fn();
  render(
    <>
      <Celebration open title="每日达标" onClose={close} />
      <Celebration open title="新徽章" onClose={close} />
    </>,
  );
  expect(screen.getByRole("status", { name: "每日达标" })).toBeVisible();
  expect(screen.getByRole("status", { name: "新徽章" })).toBeVisible();
  fireEvent(window, new Event("hashchange"));
  expect(close).toHaveBeenCalledTimes(2);
});

it("下一词和本轮收获从页首开始，避免复用上一题的滚动位置", async () => {
  const { user } = await begin();
  const page = screen
    .getByRole("heading", { name: "苹果" })
    .closest(".wordtide-study-page")!;
  for (const word of ["apple", "friend", "happy"]) {
    await user.type(await screen.findByLabelText("输入英文"), word);
    await user.click(screen.getByRole("button", { name: "检查拼写" }));
    const next = await screen.findByRole("button", {
      name: word === "happy" ? "看看本轮收获" : "下一词",
    });
    await waitFor(() => expect(next).toBeEnabled());
    page.scrollTop = 150;
    await user.click(next);
    await waitFor(() => expect(page.scrollTop).toBe(0));
  }
});

it("等价表达不会被标记为用过提示，可以继续练教材拼写", () => {
  const equivalent: Attempt = {
    id: "s:0",
    sessionId: "s",
    entryId: "provided:everyone",
    lexiconId: "provided:3a",
    contentVersion: "1",
    answeredAt: "2026-12-18T12:00:00Z",
    localDate: "2026-12-18",
    outcome: "assisted",
    correctness: "correct",
    targetMatched: false,
    help: "none",
    answer: "everybody",
  };
  expect(feedbackCopy(equivalent, 0).title).toBe("这个表达也对！");
  expect(canRevealAnswer(equivalent)).toBe(true);
});
