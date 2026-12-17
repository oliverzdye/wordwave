import { afterEach, expect, it, vi } from "vitest";
import { act, screen } from "@testing-library/react";
import { begin } from "./helpers";

afterEach(() => vi.unstubAllGlobals());

it("keeps the spelling layout steady across viewport and focus changes", async () => {
  const viewport = Object.assign(new EventTarget(), {
    height: 844,
    width: 390,
    scale: 1,
    offsetTop: 0,
  });
  vi.stubGlobal("innerWidth", 390);
  vi.stubGlobal("innerHeight", 844);
  vi.stubGlobal("visualViewport", viewport);
  await begin();
  const input = screen.getByLabelText("输入英文");
  const layout = document.querySelector(".feed-frame");
  expect(layout).toBeInTheDocument();
  const keyboard = screen.getByRole("group", { name: "拼写键盘" });

  act(() => input.focus());
  for (const [height, scale] of [
    [440, 1],
    [390, 1.5],
    [844, 1],
  ]) {
    act(() => {
      viewport.height = height;
      viewport.scale = scale;
      viewport.dispatchEvent(new Event("resize"));
    });
    expect(layout).not.toHaveClass("keyboard-open");
    expect(keyboard).toBeVisible();
  }
});
