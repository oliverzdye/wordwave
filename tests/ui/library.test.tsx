import { it, expect } from "vitest";
import { screen, waitFor } from "@testing-library/react";
import { setup } from "./helpers";
import { providedBook } from "../fixtures/provided";

it("统一词库选择区分待开放和自定义词库，并支持搜索和分类", async () => {
  const { user } = await setup();
  await user.click(screen.getByRole("link", { name: /^刷词$/ }));
  const trigger = await screen.findByRole("button", { name: "更换词库或单元" });
  await user.click(trigger);
  expect(screen.getByRole("button", { name: providedBook.title })).toBeDisabled();
  await user.click(screen.getByRole("button", { name: "自定义" }));
  expect(screen.queryByRole("button", { name: providedBook.title })).not.toBeInTheDocument();
  await user.type(screen.getByRole("searchbox"), "生活");
  await user.click(screen.getByRole("button", { name: "我的生活词表" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  await user.click(screen.getByRole("link", { name: /^练习$/ }));
  expect(await screen.findByRole("button", { name: "更换练习词库或单元" })).toHaveTextContent("我的生活词表");
});
