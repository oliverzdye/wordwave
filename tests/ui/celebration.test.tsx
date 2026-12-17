import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Celebration } from "../../src/features/rewards/Celebration";

afterEach(() => {
  vi.useRealTimers();
});

it("达标时只撒花一次，彩纸先退场，提示随后自动收起", () => {
  vi.useFakeTimers();
  const onClose = vi.fn();
  render(<Celebration open onClose={onClose} />);

  const toast = screen.getByRole("status");
  expect(toast).toBeVisible();
  expect(toast).not.toHaveAttribute("aria-modal");
  expect(screen.getByTestId("celebration-confetti")).toBeInTheDocument();

  act(() => vi.advanceTimersByTime(1800));
  expect(screen.queryByTestId("celebration-confetti")).not.toBeInTheDocument();
  expect(toast).toBeVisible();

  act(() => vi.advanceTimersByTime(2400));
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("Esc 和关闭按钮都能提前收起，不遮挡其他操作", () => {
  vi.useFakeTimers();
  const onClose = vi.fn();
  const { rerender } = render(<Celebration open onClose={onClose} />);

  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  expect(onClose).toHaveBeenCalledTimes(1);

  rerender(<Celebration open onClose={onClose} />);
  fireEvent.keyDown(window, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(2);
});
