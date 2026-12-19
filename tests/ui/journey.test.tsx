import { it, expect } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { begin } from "./helpers";
import App from "../../src/app/App";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
it("选择课程后今天可以一键开始，练过词数与作答次数分开", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("拼对了！");
  await user.click(screen.getByRole("button", { name: "稍后继续" }));
  await screen.findByRole("heading", { name: "今天的练习" });
  expect(screen.getByRole("button", { name: "继续练习" })).toBeEnabled();
  await user.click(screen.getByRole("button", { name: "练习记录" }));
  expect(await screen.findByRole("heading", { name: "练习记录" })).toBeVisible();
  expect(await screen.findByText("累计练习词数")).toBeVisible();
  expect(await screen.findByText("作答次数")).toBeVisible();
});

it("完成每日目标后仍可继续练习当前单元", async () => {
  const lexicon = parseLexicon({
    ...fixture,
    id: "custom:continue",
    title: "继续练习词表",
    entries: Array.from({ length: 5 }, (_, i) => ({
      ...fixture.entries[i % fixture.entries.length],
      id: `custom:continue:word-${i}`,
      english: `word${i}`,
      chinese: `第${i + 1}个词`,
    })),
  });
  const repo = await openRepository(crypto.randomUUID());
  await repo.importLexicon(lexicon);
  await repo.patchPreferences({
    selectedBookId: lexicon.id,
    selectedUnitId: "u1",
    dailyGoal: 5,
  });
  location.hash = "#today";
  render(<App repository={repo} catalog={[]} />);
  const user = (await import("@testing-library/user-event")).default.setup();
  await screen.findByRole("heading", { name: "今天的练习" });
  await user.click(screen.getByRole("button", { name: "开始今天的练习" }));
  for (let i = 0; i < 5; i++) {
    await user.type(await screen.findByLabelText("输入英文"), `word${i}`);
    await user.click(screen.getByRole("button", { name: "检查拼写" }));
    const nextButton = await screen.findByRole("button", {
      name: i === 4 ? "看看本轮收获" : "下一词",
    });
    await waitFor(() => expect(nextButton).toBeEnabled());
    await user.click(nextButton);
  }
  await user.click(await screen.findByRole("button", { name: "今天先到这里" }));
  expect(await screen.findByRole("heading", { name: "今日目标已达成" })).toBeVisible();
  expect(screen.getByRole("button", { name: "再练一轮" })).toBeVisible();
  expect(screen.getByText("今天已练", { exact: false })).toBeVisible();
});
it("答后巩固重输不覆盖首次统计", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "appel");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await screen.findByText("差一点点！");
  await user.click(screen.getByRole("button", { name: "收起答案，再拼一次" }));
  await user.clear(screen.getByLabelText("再拼一次"));
  await user.type(screen.getByLabelText("再拼一次"), "apple");
  await user.click(screen.getByRole("button", { name: "再检查" }));
  await screen.findByText("这次拼对了！");
  await user.click(screen.getByRole("button", { name: "下一词" }));
  for (const [word, next] of [
    ["friend", "下一词"],
    ["happy", "看看本轮收获"],
  ]) {
    await screen.findByRole("heading", {
      name: word === "friend" ? "朋友" : "高兴的",
    });
    await waitFor(() =>
      expect(screen.getByLabelText("输入英文")).not.toHaveAttribute("readonly"),
    );
    await user.type(await screen.findByLabelText("输入英文"), word);
    await user.click(screen.getByRole("button", { name: "检查拼写" }));
    await screen.findByText(/拼对了！|2 连击！/);
    await user.click(screen.getByRole("button", { name: next }));
  }
  expect(await screen.findByText("提示后或再次拼对")).toBeVisible();
  expect(screen.queryByText("借助帮助拼对")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "今天先到这里" }));
  await user.click(await screen.findByRole("button", { name: "练习记录" }));
  expect(await screen.findByText("再次拼对", { exact: true })).toBeVisible();
  expect(screen.queryByText("收起答案后重新拼对")).not.toBeInTheDocument();
});
