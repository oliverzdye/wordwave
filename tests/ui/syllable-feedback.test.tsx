import { expect, it } from "vitest";
import { screen, waitFor, cleanup, render } from "@testing-library/react";
import { begin } from "./helpers";
import App from "../../src/app/App";

it("shows syllables only after a nonempty saved answer and hides them to retry", async () => {
  const { repo, user } = await begin();
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
  await user.type(screen.getByLabelText("输入英文"), "appel");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  expect(await screen.findByLabelText("音节记忆")).toHaveTextContent(
    "2 个音节",
  );
  expect(screen.getByText("apple", { exact: true })).toBeVisible();
  expect(screen.queryByLabelText("再拼一次")).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "收起答案，再拼一次" }));
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
  expect(screen.getByLabelText("再拼一次")).toHaveValue("");
  await user.type(screen.getByLabelText("再拼一次"), "apple");
  await user.click(screen.getByRole("button", { name: "再检查" }));
  await screen.findByText("这次拼对了！");
  expect((await repo.read()).attempts[0].outcome).toBe("incorrect");
});

it("refreshing a hidden-answer retry does not reveal the spelling again", async () => {
  const { user, repo } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "appel");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  await user.click(
    await screen.findByRole("button", { name: "收起答案，再拼一次" }),
  );
  await user.type(screen.getByLabelText("再拼一次"), "ap");
  cleanup();
  render(<App repository={repo} catalog={[]} />);
  expect(await screen.findByLabelText("再拼一次")).toHaveValue("ap");
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
});

it("correct answers also show syllables and next card hides them", async () => {
  const { user } = await begin();
  await user.type(screen.getByLabelText("输入英文"), "apple");
  await user.click(screen.getByRole("button", { name: "检查拼写" }));
  expect(await screen.findByLabelText("音节记忆")).toBeVisible();
  await waitFor(() =>
    expect(screen.getByRole("button", { name: "下一词" })).toBeEnabled(),
  );
  await user.click(screen.getByRole("button", { name: "下一词" }));
  await screen.findByRole("heading", { name: "朋友" });
  expect(screen.queryByLabelText("音节记忆")).not.toBeInTheDocument();
});
