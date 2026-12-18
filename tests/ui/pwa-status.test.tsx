import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act, render, screen, waitFor } from "@testing-library/react";
import { feedback } from "../fixtures/progress";
import { emptySnapshot } from "../../src/storage/types";

vi.mock("../../src/app/AppProvider", () => ({ useWords: vi.fn() }));
vi.mock("../../src/pwa/register", async (original) => ({
  ...(await original<typeof import("../../src/pwa/register")>()),
  registerPwa: vi.fn(),
  reloadPage: vi.fn(),
}));
import { useWords } from "../../src/app/AppProvider";
import { registerPwa, reloadPage } from "../../src/pwa/register";
import { PwaStatus } from "../../src/pwa/PwaStatus";

const useWordsMock = vi.mocked(useWords);
const registerPwaMock = vi.mocked(registerPwa);
const reloadMock = vi.mocked(reloadPage);
function setup(route = "today", durable = true) {
  const snapshot = { ...emptySnapshot(), sessions: [feedback] };
  snapshot.preferences.activeSessionId = feedback.id;
  const repo = {
    durable,
    read: vi.fn().mockResolvedValue(snapshot),
    saveDraft: vi.fn().mockResolvedValue({ durable: true }),
  };
  const value = {
    snapshot,
    repo,
    durable,
    route,
    go: vi.fn(),
  } as unknown as ReturnType<typeof useWords>;
  useWordsMock.mockReturnValue(value);
  registerPwaMock.mockImplementation(async (onReady) => {
    onReady();
    return { dispose: vi.fn() };
  });
  sessionStorage.setItem(
    "wordtide-draft:s:0",
    JSON.stringify({
      entryId: feedback.queue[feedback.index],
      answer: "appel",
      retry: "",
    }),
  );
  return { value, repo };
}
beforeEach(() => vi.stubEnv("PROD", true));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  sessionStorage.clear();
});

it("后台自动应用新版，先保存草稿，不显示更新按钮或保存进度横幅", async () => {
  const { repo } = setup();
  const { container } = render(<PwaStatus />);
  await waitFor(() => expect(reloadMock).toHaveBeenCalledOnce());
  expect(repo.saveDraft).toHaveBeenCalledWith(feedback.id, feedback.index, {
    entryId: feedback.queue[feedback.index],
    answer: "appel",
    retry: "",
  });
  expect(container).toBeEmptyDOMElement();
  expect(
    screen.queryByRole("button", { name: "更新应用" }),
  ).not.toBeInTheDocument();
});
it("练习中只在后台更新，离开练习后自动刷新且不丢草稿", async () => {
  const { value, repo } = setup("practice");
  const { rerender, container } = render(<PwaStatus />);
  await waitFor(() => expect(registerPwaMock).toHaveBeenCalledOnce());
  expect(repo.read).not.toHaveBeenCalled();
  expect(reloadMock).not.toHaveBeenCalled();
  useWordsMock.mockReturnValue({ ...value, route: "library" });
  rerender(<PwaStatus />);
  await waitFor(() => expect(reloadMock).toHaveBeenCalledOnce());
  expect(container).toBeEmptyDOMElement();
});
it("词表编辑页和内存回退不自动刷新，无需用户处理更新", async () => {
  const { value, repo } = setup("progress/data");
  const { rerender, container } = render(<PwaStatus />);
  await waitFor(() => expect(registerPwaMock).toHaveBeenCalledOnce());
  useWordsMock.mockReturnValue({ ...value, route: "today", durable: false });
  rerender(<PwaStatus />);
  expect(repo.read).not.toHaveBeenCalled();
  expect(reloadMock).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});
it("保存失败时静默延后刷新，不能刷新丢失输入或卡住界面", async () => {
  const { repo } = setup();
  repo.saveDraft.mockRejectedValue(new Error("blocked"));
  const { container } = render(<PwaStatus />);
  await waitFor(() => expect(repo.saveDraft).toHaveBeenCalledOnce());
  expect(reloadMock).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});
it("等待保存时重新进入练习，不在迟到的完成回调中刷新", async () => {
  const { value, repo } = setup();
  let finish!: (data: typeof value.snapshot) => void;
  repo.read.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { rerender, container } = render(<PwaStatus />);
  await waitFor(() => expect(repo.read).toHaveBeenCalledOnce());
  useWordsMock.mockReturnValue({ ...value, route: "practice" });
  rerender(<PwaStatus />);
  await act(async () => {
    finish(value.snapshot);
  });
  expect(reloadMock).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});
it("SW 注册失败时静默继续使用应用", async () => {
  setup();
  registerPwaMock.mockRejectedValue(new Error("offline"));
  const { container } = render(<PwaStatus />);
  await waitFor(() => expect(registerPwaMock).toHaveBeenCalledOnce());
  expect(reloadMock).not.toHaveBeenCalled();
  expect(container).toBeEmptyDOMElement();
});

it("保存长时间未完成时后台延后，重试不堆积写入且没有阻塞横幅", async () => {
  vi.useFakeTimers();
  try {
    const { repo } = setup();
    repo.read.mockImplementation(() => new Promise(() => {}));
    const { container, unmount } = render(<PwaStatus />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(16000);
    });
    expect(repo.read).toHaveBeenCalledOnce();
    expect(repo.saveDraft).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it("刷词页等手势结束和进度保存后更新，不必先离开刷词页", async () => {
  vi.useFakeTimers();
  try {
    const { repo } = setup("mode/feed");
    const { unmount } = render(<PwaStatus />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
      dispatchEvent(new Event("touchend"));
      await vi.advanceTimersByTimeAsync(400);
    });
    expect(repo.read).not.toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTimeAsync(1500).then(() => {}));
    expect(repo.saveDraft).toHaveBeenCalledOnce();
    expect(reloadMock).toHaveBeenCalledOnce();
    unmount();
  } finally {
    vi.useRealTimers();
  }
});

it("词卡详情打开或正在选词库时不打断用户", async () => {
  vi.useFakeTimers();
  try {
    const { value, repo } = setup("mode/feed");
    const { rerender, unmount } = render(
      <>
        <PwaStatus />
        <dialog open />
      </>,
    );
    await act(async () => vi.advanceTimersByTimeAsync(3000).then(() => {}));
    useWordsMock.mockReturnValue({ ...value, libraryOpen: true });
    rerender(
      <>
        <PwaStatus />
      </>,
    );
    await act(async () => vi.advanceTimersByTimeAsync(3000).then(() => {}));
    expect(repo.read).not.toHaveBeenCalled();
    expect(reloadMock).not.toHaveBeenCalled();
    unmount();
  } finally {
    vi.useRealTimers();
  }
});
