import { afterEach, expect, it, vi } from "vitest";
import {
  act,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { ExplorePage } from "../../src/features/feed/ExplorePage";
import {
  IllustrationArt,
  previewIllustration,
} from "../../src/features/feed/IllustrationArt";
import { useKnownWords } from "../../src/features/feed/useKnownWords";
import { playWord, stopWordAudio } from "../../src/learning/word-audio";

const save = vi.hoisted(() => vi.fn());
vi.mock("../../src/app/AppProvider", () => ({
  useWords: () => ({ lexicons: [], favorites: [], addExploredWords: save }),
}));

afterEach(() => {
  stopWordAudio();
  localStorage.clear();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("same-tab known-word changes are scoped to the active learner", () => {
  const feed = renderHook(() => useKnownWords("learner-1"));
  const picker = renderHook((id: string) => useKnownWords(id), {
    initialProps: "learner-1",
  });
  act(() => {
    feed.result.current.setKnown("school", true);
  });
  expect(picker.result.current.ids.has("school")).toBe(true);
  picker.rerender("learner-2");
  expect(picker.result.current.ids.size).toBe(0);
  act(() => {
    picker.result.current.setKnown("friend", true);
  });
  expect([...feed.result.current.ids]).toEqual(["school"]);
});

it("drops the placeholder scene as soon as the illustration loads", () => {
  const { container } = render(<IllustrationArt {...previewIllustration} />);
  expect(
    container.querySelector(".feed-illustration-fallback"),
  ).toBeInTheDocument();
  fireEvent.load(container.querySelector(".feed-illustration-word")!);
  expect(container.querySelector(".feed-illustration-fallback")).toBeNull();
  expect(container.querySelector(".feed-illustration-art")).toHaveAttribute(
    "data-atlas",
    "true",
  );
});

it("can wait for a course recording to end, including after a cancelled attempt", async () => {
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockImplementation(() => {});
  const url = "https://example.invalid/course.mp3";
  const first = playWord("school", url, true);
  const done = vi.fn();
  const second = playWord("school", url, true).then(done);
  expect(await first).toBe(false);
  expect(done).not.toHaveBeenCalled();
  const clip = play.mock.instances[1] as HTMLMediaElement;
  expect(clip.src).toBe(url);
  fireEvent.ended(clip);
  await second;
  expect(done).toHaveBeenCalledWith(true);
});

it("a late save for one object does not label the next object as saved", async () => {
  let finish!: () => void;
  save.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  render(<ExplorePage />);
  fireEvent.click(screen.getByRole("button", { name: /早餐桌/ }));
  fireEvent.click(screen.getByRole("button", { name: "加入词表" }));
  fireEvent.click(screen.getAllByRole("button", { name: "cup" })[0]);
  await act(async () => finish());
  expect(screen.getByRole("heading", { name: "cup" })).toBeVisible();
  expect(screen.queryByText("apple 已加入词表")).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
});

it("returning from a photo cancels recognition and restores the camera entry", async () => {
  vi.stubGlobal("URL", {
    createObjectURL: () => "blob:photo",
    revokeObjectURL: vi.fn(),
  });
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 1;
      naturalHeight = 1;
      decode = async () => {};
    },
  );
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
    fillRect() {},
    drawImage() {},
  } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, "toDataURL").mockReturnValue(
    "data:image/jpeg;base64,AA==",
  );
  const fetch = vi.fn(
    (_path: string, _options: RequestInit) => new Promise<Response>(() => {}),
  );
  vi.stubGlobal("fetch", fetch);
  const { container } = render(<ExplorePage />);
  fireEvent.change(container.querySelector("input[type=file]")!, {
    target: { files: [new File(["x"], "photo.jpg")] },
  });
  await waitFor(() => expect(fetch).toHaveBeenCalledOnce());
  fireEvent.click(screen.getByRole("button", { name: "返回探索" }));
  expect(fetch.mock.calls[0][1].signal?.aborted).toBe(true);
  expect(screen.getByRole("button", { name: "打开相机" })).toHaveFocus();
  expect(screen.queryByText("正在识别照片…")).toBeNull();
});
