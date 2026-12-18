import { afterEach, it, expect, vi } from "vitest";
import {
  render,
  screen,
  fireEvent,
  waitFor,
  within,
} from "@testing-library/react";
import { begin, setup, openFixtureUnits } from "./helpers";
import { AnswerCelebration } from "../../src/features/rewards/AnswerCelebration";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("提示后自动朗读，作答反馈可以重复朗读", async () => {
  vi.spyOn(HTMLMediaElement.prototype, "play").mockRejectedValue(
    new Error("audio unavailable"),
  );
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  class FakeUtterance {
    constructor(public text: string) {}
  }
  const speak = vi.fn();
  const cancel = vi.fn();
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("speechSynthesis", { speak, cancel });

  const { user } = await begin();
  // Count only hint and feedback speech, not any card read during setup.
  speak.mockClear();
  await user.click(screen.getByRole("button", { name: "给我一点提示" }));
  await screen.findByText(/首字母提示：a/);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.calls[0][0].text).toBe("apple");
  await user.click(screen.getByRole("button", { name: "朗读单词" }));
  expect(speak).toHaveBeenCalledTimes(2);

  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("用提示拼对了！");
  expect(screen.queryByTestId("answer-celebration")).not.toBeInTheDocument();
  expect(screen.getByText("apple", { exact: true })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "朗读正确答案" }));
  await waitFor(() => expect(speak).toHaveBeenCalledTimes(3));
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
});

it("提示保存失败时不会自动朗读", async () => {
  class FakeUtterance {
    constructor(public text: string) {}
  }
  const speak = vi.fn();
  vi.stubGlobal("SpeechSynthesisUtterance", FakeUtterance);
  vi.stubGlobal("speechSynthesis", { speak, cancel: vi.fn() });

  const { repo, user } = await begin();
  repo.saveSession = async () => {
    throw new Error("save blocked");
  };
  // Count only hint and feedback speech, not any card read during setup.
  speak.mockClear();
  await user.click(screen.getByRole("button", { name: "给我一点提示" }));
  await screen.findByText("这次作答还没保存成功，请再试一次。");
  expect(speak).not.toHaveBeenCalled();
});

it("没有浏览器朗读能力时仍可完成作答", async () => {
  vi.stubGlobal("speechSynthesis", undefined);
  vi.stubGlobal("SpeechSynthesisUtterance", undefined);

  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("拼对了！");
  expect(
    screen.queryByRole("button", { name: "朗读正确答案" }),
  ).not.toBeInTheDocument();
  expect(
    screen.getByText("此设备暂时无法朗读，可以先看拼写巩固。"),
  ).toBeVisible();
  expect(screen.getByLabelText("音节记忆")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });
});

it("庆祝组件显示答对和 XP", () => {
  render(<AnswerCelebration combo={1} reward={10} tone="perfect" />);

  expect(screen.getByTestId("answer-celebration")).toBeVisible();
  expect(screen.getByText("答对啦", { exact: true })).toBeVisible();
  expect(screen.getByText("+10 XP", { exact: true })).toBeVisible();
});

it("庆祝组件显示连击标签", () => {
  render(<AnswerCelebration combo={2} reward={10} tone="combo" />);

  expect(screen.getByTestId("answer-celebration")).toBeVisible();
  expect(screen.getByText("连续答对 2 题", { exact: true })).toBeVisible();
  expect(screen.getByText("+10 XP", { exact: true })).toBeVisible();
});

it("独立答对后显示即时庆祝和 XP", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));

  const celebration = await screen.findByTestId("answer-celebration");
  expect(celebration).toBeVisible();
  expect(
    within(celebration).getByText("答对啦", { exact: true }),
  ).toBeVisible();
  expect(
    within(celebration).getByText("+10 XP", { exact: true }),
  ).toBeVisible();
  expect(screen.getByRole("button", { name: "下一词" })).toBeEnabled();
});

it("连续独立答对时显示连击庆祝", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "下一词" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });

  await user.type(screen.getByLabelText("输入英文"), "friend");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));

  const celebration = await screen.findByTestId("answer-celebration");
  expect(celebration).toBeVisible();
  expect(
    within(celebration).getByText("连续答对 2 题", { exact: true }),
  ).toBeVisible();
  expect(
    within(celebration).getByText("+10 XP", { exact: true }),
  ).toBeVisible();
});

it("单元页不提前展示中英词表，进入后每次只有一个中文提示", async () => {
  const { user } = await setup();
  await openFixtureUnits(user);
  expect(screen.queryByText("apple")).not.toBeInTheDocument();
  expect(screen.queryByText("friend")).not.toBeInTheDocument();
  expect(document.querySelector(".word-list")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "开始练习" }));
  await screen.findByRole("heading", { name: "苹果" });
  expect(screen.queryByText("朋友")).not.toBeInTheDocument();
  expect(document.querySelectorAll(".letter-slot")).toHaveLength(5);
});
it("不泄露答案，输入法 Enter 不提交，普通提交仅记一次", async () => {
  const { repo, user } = await begin();
  const input = screen.getByLabelText("输入英文");
  expect(screen.queryByText("apple")).not.toBeInTheDocument();
  await user.type(input, "apple");
  fireEvent.keyDown(input, { key: "Enter", code: "Enter", isComposing: true });
  expect((await repo.read()).attempts).toHaveLength(0);
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("拼对了！");
  expect(
    screen.queryByRole("button", { name: "查看答案" }),
  ).not.toBeInTheDocument();
  expect(document.querySelector(".answer-word")).toHaveTextContent("apple");
  expect((await repo.read()).attempts).toHaveLength(1);
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "下一词" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await waitFor(() => expect(screen.getByText("朋友")).toBeInTheDocument());
});
it("提示后不计独立正确，错误重输不覆盖首次结果", async () => {
  const { repo, user } = await begin();
  await user.click(screen.getByRole("button", { name: "给我一点提示" }));
  await screen.findByText(/首字母提示：a/);
  await waitFor(() => expect(screen.getByLabelText("输入英文")).toBeEnabled());
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("用提示拼对了！");
  expect(screen.queryByTestId("answer-celebration")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "查看答案" }),
  ).not.toBeInTheDocument();
  expect((await repo.read()).attempts[0].outcome).toBe("assisted");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "下一词" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });
  await user.type(screen.getByLabelText("输入英文"), "frend");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("差一点点！");
  expect(screen.queryByTestId("answer-celebration")).not.toBeInTheDocument();
  expect(document.querySelector(".answer-word")).toHaveTextContent("friend");
  expect(screen.getByLabelText("音节记忆")).toBeVisible();
  await user.click(screen.getByRole("button", { name: "收起答案，再拼一次" }));
  await user.clear(screen.getByLabelText("再拼一次"));
  await user.type(screen.getByLabelText("再拼一次"), "friend");
  fireEvent.keyDown(screen.getByLabelText("再拼一次"), {
    key: "Enter",
    code: "Enter",
    isComposing: true,
  });
  expect(
    screen.queryByText("这次拼对了！"),
  ).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "再检查" }));
  expect(await screen.findByText("这次拼对了！")).toBeVisible();
  expect(screen.queryByTestId("answer-celebration")).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "查看答案" }),
  ).not.toBeInTheDocument();
  expect((await repo.read()).attempts[1].outcome).toBe("incorrect");
  expect((await repo.read()).attempts).toHaveLength(2);
});
it("复习入口不提前展示答案，复习依然逐张拼写", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "appel");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("差一点点！");
  await user.click(screen.getByRole("button", { name: "稍后继续" }));
  await user.click(screen.getByRole("button", { name: /我的复习本/ }));
  await user.click(await screen.findByRole("button", { name: "错词本" }));
  expect(screen.queryByText("apple")).not.toBeInTheDocument();
  expect(document.querySelector(".word-list")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "开始复习" }));
  await screen.findByRole("heading", { name: "苹果" });
  expect(screen.getByLabelText("输入英文")).toHaveValue("");
});
it("提交后自动揭示英文和音节，下一张重新隐藏且不覆盖首次错误", async () => {
  const { repo, user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "appel");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("差一点点！");
  expect(screen.getByLabelText("音节记忆")).toBeVisible();
  expect(screen.getByText("apple", { exact: true })).toBeVisible();
  expect((await repo.read()).attempts[0].outcome).toBe("incorrect");
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });
  expect(screen.queryByText("friend")).not.toBeInTheDocument();
  expect(document.querySelector(".answer-word")).not.toBeInTheDocument();
  expect(screen.getByLabelText("输入英文")).toHaveValue("");
  await user.click(screen.getByRole("button", { name: "查看答案" }));
  await waitFor(() =>
    expect(document.querySelector(".answer-word")).toHaveTextContent("friend"),
  );
  expect((await repo.read()).attempts[1].outcome).toBe("assisted");
});
it("等待保存后才显示反馈，快速重复点击只记一次", async () => {
  const { repo, user } = await begin();
  const original = repo.saveAttempt.bind(repo);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  repo.saveAttempt = async (a, s) => {
    await gate;
    return original(a, s);
  };
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.dblClick(screen.getByRole("button", { name: "检查拼写" }));
  expect(screen.queryByText("拼对了！")).not.toBeInTheDocument();
  release();
  await screen.findByText("拼对了！");
  expect((await repo.read()).attempts).toHaveLength(1);
});
it("用了首字母提示仍拼错时展示答案巩固，收起后清空重拼", async () => {
  const { user, repo } = await begin();
  await user.click(screen.getByRole("button", { name: "给我一点提示" }));
  await screen.findByText(/首字母提示/);
  await user.type(screen.getByLabelText("输入英文"), "zzzzz");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("差一点点！");
  expect(screen.queryByLabelText("再拼一次")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "收起答案，再拼一次" }));
  expect(screen.getByLabelText("再拼一次")).toHaveValue("");
  const saved = (await repo.read()).attempts[0];
  expect(saved.correctness).toBe("incorrect");
  expect(saved.help).toBe("initial");
});
it("查看答案后先收起才能重拼，重拼成功另存且不覆盖首次结果", async () => {
  const { user, repo } = await begin();
  await user.click(screen.getByRole("button", { name: "查看答案" }));
  await screen.findByText("apple");
  expect(screen.queryByLabelText("再拼一次")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "收起答案，再拼一次" }));
  await user.type(screen.getByLabelText("再拼一次"), "apple");
  await user.click(screen.getByRole("button", { name: "再检查" }));
  await screen.findByText("这次拼对了！");
  expect((await repo.read()).sessions[0].reinforced).toContain(
    "custom:daily:apple",
  );
  expect((await repo.read()).attempts[0].correctness).toBe("unanswered");
});
