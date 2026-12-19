import { afterEach, expect, it, vi } from "vitest";
import * as api from "../../src/features/parent/parent-api";
import { accountRequest } from "../../src/features/parent/account-request";
import { syncParentLearning } from "../../src/features/parent/parent-sync";
import { openRepository } from "../../src/storage/repository";
import { currentAttempts } from "../../src/learning/plans";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("账号服务仅展示明确的产品文案，拒绝无效身份或令牌", async () => {
  const send = vi.fn();
  vi.stubGlobal("fetch", send);
  for (const [payload, code] of [
    [{ code: 500, message: "internal debug" }, 500],
    [{ code: 0, success: false, message: "internal debug" }, 0],
    [{ code: 403 }, 401],
    [{ code: 0, data: { id: "bad" } }, -2],
  ] as const) {
    send.mockResolvedValueOnce({ ok: true, json: async () => payload });
    await expect(api.fetchParentUser("demo")).rejects.toMatchObject({
      code,
      message: expect.not.stringContaining("internal debug"),
    });
  }
  send.mockResolvedValueOnce({
    ok: true,
    json: async () => ({ code: 0, data: {} }),
  });
  await expect(
    api.signInWithPhone({ phone: "13811116666", code: "0000" }),
  ).rejects.toMatchObject({ code: -2 });
  expect(send.mock.calls[0][1]).toMatchObject({
    redirect: "error",
    cache: "no-store",
  });
});

it("切换学生会取消请求，旧版 WebView 不依赖 AbortSignal 静态方法", async () => {
  vi.useFakeTimers();
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_, { signal }) =>
        new Promise((_, reject) =>
          signal.addEventListener("abort", () => reject(new Error("aborted"))),
        ),
    ),
  );
  const controller = new AbortController();
  const pending = accountRequest("/mock", { signal: controller.signal });
  controller.abort();
  await expect(pending).rejects.toThrow("aborted");
  const request = expect(accountRequest("/mock", {})).rejects.toThrow(
    "aborted",
  );
  await vi.advanceTimersByTimeAsync(12001);
  await request;
  expect(vi.getTimerCount()).toBe(0);
});

const word = (
  id: number,
  name: string,
  meaning: string,
): api.WordSituation => ({
  wordId: id,
  word: name,
  wordCn: meaning,
  studyStatus: 1,
  wordImageUrl: null,
  wordAudioUrl: null,
  animationUrl: null,
});

it("重复同步、排序变化或补全释义不丢历史，失败的明细可以下一次补入", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const blue = word(11, "blue", "蓝");
  const green = word(22, "green", "绿");
  const words = vi
    .spyOn(api, "fetchWordSituation")
    .mockResolvedValue([blue, blue, green]);
  const detail = vi
    .spyOn(api, "fetchWordDetail")
    .mockImplementation(async (_token, _student, id) => ({
      word: id === 11 ? "blue" : "green",
      studyCount: 1,
      readCount: 1,
      evaluationResults: 0,
    }))
    .mockRejectedValueOnce(new Error("try again"));
  vi.spyOn(api, "fetchStreak").mockRejectedValue(new Error());
  vi.spyOn(api, "fetchCumulativeData").mockRejectedValue(new Error());
  vi.spyOn(api, "fetchLearningHistory").mockResolvedValue([]);
  try {
    await syncParentLearning(repo, "mock", 123);
    const first = await repo.read();
    expect(first.attempts).toHaveLength(1);
    expect(first.attempts[0].entryId).toBe(
      first.customLexicons[0].entries[1].id,
    );
    await repo.saveFavorites([first.attempts[0].entryId]);
    words.mockResolvedValue([green, blue]);
    await syncParentLearning(repo, "mock", 123);
    const second = await repo.read();
    expect(second.attempts).toHaveLength(2);
    expect(second.favorites).toEqual([second.customLexicons[0].entries[0].id]);
    expect(currentAttempts(second, second.customLexicons)).toHaveLength(2);
    words.mockResolvedValue([green, { ...blue, wordCn: "蓝色" }]);
    await syncParentLearning(repo, "mock", 123);
    await syncParentLearning(repo, "mock", 123);
    const third = await repo.read();
    expect(third.attempts).toEqual(second.attempts);
    expect(third.customLexicons[0].entries[1].chinese).toBe("蓝色");
    expect(detail).toHaveBeenCalledTimes(3);
    words.mockResolvedValue([]);
    await syncParentLearning(repo, "mock", 123);
    expect((await repo.read()).customLexicons).toEqual(third.customLexicons);
  } finally {
    await repo.close();
  }
});

it("旧版序号词条在词库换序后仍对应原收藏", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const first = word(77, "spring", "春");
  const added = word(88, "winter", "冬");
  const { buildWordCampLexicon } =
    await import("../../src/features/parent/parent-sync");
  const legacy = buildWordCampLexicon([first], 7);
  const legacyId = legacy.id + ":all:1";
  legacy.entries[0].id = legacyId;
  legacy.contentVersion = "legacy";
  vi.spyOn(api, "fetchWordSituation").mockResolvedValue([
    { ...added, studyStatus: 0 },
    { ...first, studyStatus: 0 },
  ]);
  vi.spyOn(api, "fetchStreak").mockRejectedValue(new Error());
  vi.spyOn(api, "fetchCumulativeData").mockRejectedValue(new Error());
  vi.spyOn(api, "fetchLearningHistory").mockResolvedValue([]);
  try {
    await repo.importLexicon(legacy);
    await repo.saveFavorites([legacyId]);
    await syncParentLearning(repo, "mock", 7);
    const data = await repo.read();
    const favorite = data.customLexicons[0].entries.find(
      (entry) => entry.id === data.favorites[0],
    );
    expect(favorite?.english).toEqual("spring");
  } finally {
    await repo.close();
  }
});
