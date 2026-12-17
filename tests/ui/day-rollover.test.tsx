import { it, expect, vi, afterEach } from "vitest";
import { render, screen, act } from "@testing-library/react";
import { emptySnapshot } from "../../src/storage/types";
import { TodayPage } from "../../src/features/today/TodayPage";
vi.mock("../../src/app/AppProvider", () => ({
  useWords: () => ({
    snapshot: emptySnapshot(),
    lexicons: [],
    loadingBooks: {},
    go: vi.fn(),
    resume: vi.fn(),
    startDaily: vi.fn(),
  }),
  act: vi.fn(),
}));
afterEach(() => vi.useRealTimers());
it("页面跨过午夜后会更新今天日期，不要求手工刷新", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 9, 23, 23, 59, 30));
  render(<TodayPage />);
  expect(screen.getByText(/10月23日/)).toBeVisible();
  await act(async () => {
    vi.advanceTimersByTime(60_000);
  });
  expect(screen.getByText(/10月24日/)).toBeVisible();
});
