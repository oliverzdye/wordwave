import { useState } from "react";
import { it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SpellingInput } from "../../src/features/practice/SpellingInput";

function Field({ template }: { template: string }) {
  const [value, setValue] = useState("");
  return (
    <SpellingInput
      id="word"
      label="输入英文"
      template={template}
      value={value}
      onChange={setValue}
    />
  );
}

it("只展示空格提示，支持连续输入、退格和定位修改", async () => {
  const user = userEvent.setup();
  render(<Field template="apple" />);
  const input = screen.getByLabelText("输入英文");
  expect(document.querySelector(".letter-slots")?.textContent).toBe("");
  expect(document.querySelectorAll(".letter-slot")).toHaveLength(5);
  await user.type(input, "applx");
  await user.keyboard("{Backspace}e");
  expect(input).toHaveValue("apple");
  expect(document.querySelector(".letter-slots")?.textContent).toBe("apple");
  fireEvent.click(document.querySelectorAll(".letter-slot")[1]);
  await user.keyboard("{Delete}P");
  expect(input).toHaveValue("aPple");
});

it("关闭系统键盘并保留英文输入语义", () => {
  render(<Field template="apple" />);
  const input = screen.getByLabelText("输入英文");
  expect(input).toHaveAttribute("inputmode", "none");
  expect(input).toHaveAttribute("lang", "en");
});

it("短语、标点与更长的答案均可输入，不被标准答案格数截断", async () => {
  const user = userEvent.setup();
  render(<Field template="let's" />);
  const input = screen.getByLabelText("输入英文");
  await user.click(input);
  await user.paste("let us");
  expect(input).toHaveValue("let us");
  await user.clear(input);
  await user.paste("Merry Christmas!");
  expect(input).toHaveValue("Merry Christmas!");
  expect(document.querySelector(".letter-slots")?.textContent).toBe(
    "Merry Christmas!",
  );
});

it("用应用内键盘输入大小写、替换选区、退格和输入短语", async () => {
  const user = userEvent.setup();
  render(<Field template="Hi, Sam!" />);
  const input = screen.getByLabelText<HTMLInputElement>("输入英文");
  const key = (name: string) =>
    user.click(screen.getByRole("button", { name }));

  await key("切换大写");
  await key("H");
  await key("i");
  await key(",");
  await key("空格");
  await key("切换大写");
  await key("S");
  await key("a");
  await key("n");
  await key("退格");
  await key("m");
  await key("!");
  expect(input).toHaveValue("Hi, Sam!");

  input.setSelectionRange(4, 7);
  await key("x");
  await key("y");
  expect(input).toHaveValue("Hi, xy!");
});
