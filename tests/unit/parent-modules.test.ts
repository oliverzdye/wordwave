import { beforeEach, describe, expect, it, vi } from "vitest";
import * as api from "../../src/features/parent/parent-api";
import {
  buildExamLexicon,
  buildWordCampLexicon,
  chineseLookup,
  syncParentLearning,
} from "../../src/features/parent/parent-sync";
import { parseLexicon } from "../../src/content/schema";
import type { Lexicon } from "../../src/content/types";
import type { Repository } from "../../src/storage/repository";
import { validateSnapshot } from "../../src/storage/backup";
import { dailySelection } from "../../src/learning/plans";
import { updateRewardsAfterAttempt } from "../../src/learning/rewards";
import { localDate } from "../../src/learning/review";

vi.mock("../../src/features/parent/parent-api", async (importOriginal) => {
  const actual = await importOriginal<typeof api>();
  return {
    ...actual,
    fetchWordSituation: vi.fn(),
    fetchWordDetail: vi.fn(),
    fetchLearningHistory: vi.fn(),
    fetchCumulativeData: vi.fn(),
    fetchStreak: vi.fn(),
  };
});

vi.stubEnv("VITE_PARENT_API_BASE_URL", "");

const word = (name: string) => ({
  wordName: name,
  wordImageUrl: `https://img.example/${name}.png`,
  wordMaleVoiceUrl: `https://img.example/${name}-m.mp3`,
  wordFemaleVoiceUrl: `https://img.example/${name}-f.mp3`,
});

describe("家长端词库适配", () => {
  it("把 exam/query 的分组转换成合法词表，并复用内置释义", () => {
    const groups: api.ExamGroup[] = [
      {
        groupName: "颜色",
        questionType: 2,
        words: [word("red"), word("blue")],
        correctWord: word("red"),
      },
      { groupName: "动物", questionType: 1, words: [word("red"), word("cat")] },
    ];
    const lookup = chineseLookup([
      { entries: [{ english: " Red ", chinese: "红色" }] } as Lexicon,
    ]);
    const lexicon = buildExamLexicon("lv1", groups, lookup);
    expect(() => parseLexicon(lexicon)).not.toThrow();
    expect(lexicon.entries).toHaveLength(3);
    expect(lexicon.entries[0].chinese).toBe("红色");
    expect(lexicon.entries[0].imageUrl).toContain("https://");
    expect(new Set(lexicon.entries.map((e) => e.english)).size).toBe(3);
  });

  it("把 wordCamp 在学单词转换成合法词表", () => {
    const lexicon = buildWordCampLexicon(
      [
        {
          wordId: 6763,
          word: "blue",
          wordCn: "蓝色",
          wordImageUrl: "https://img.example/blue.png",
          wordAudioUrl: "https://img.example/blue.mp3",
          animationUrl: null,
          studyStatus: 1,
        },
      ],
      48901,
    );
    expect(() => parseLexicon(lexicon)).not.toThrow();
    expect(lexicon.id).toBe("custom:parent-wordcamp-48901");
    expect(lexicon.entries[0].chinese).toBe("蓝色");
  });
});

describe("老用户学习数据同步", () => {
  const situation: api.WordSituation = {
    wordId: 6763,
    word: "blue",
    wordCn: "蓝色",
    wordImageUrl: "https://img.example/blue.png",
    wordAudioUrl: "https://img.example/blue.mp3",
    animationUrl: null,
    studyStatus: 1,
  };

  beforeEach(() => {
    vi.mocked(api.fetchWordSituation).mockResolvedValue([situation]);
    vi.mocked(api.fetchWordDetail).mockResolvedValue({
      word: "blue",
      studyCount: 2,
      readCount: 1,
      evaluationResults: 1,
    });
    vi.mocked(api.fetchLearningHistory).mockResolvedValue([
      {
        id: 1,
        learningDate: Date.UTC(2026, 0, 2),
        learningDateTime: Date.UTC(2026, 0, 2),
        hasEffectiveLearning: 1,
      },
    ]);
    vi.mocked(api.fetchCumulativeData).mockResolvedValue({
      cumulativeStudyDays: 1,
      cumulativeStudyDuration: 60,
      cumulativeStudyWords: 1,
      cumulativeStudyLessons: 1,
    });
    vi.mocked(api.fetchStreak).mockResolvedValue({
      promptWords: "",
      userStreak: {
        studentId: 48901,
        currentStreakDays: 3,
        lastLearningDate: null,
        streakStartDate: null,
      },
    });
  });

  it("把已学单词、明细和有效学习日写进快照", async () => {
    const repo = {
      read: vi.fn().mockResolvedValue({ customLexicons: [] }),
      importLexicon: vi.fn().mockResolvedValue({ durable: true }),
      updateLexicon: vi.fn().mockResolvedValue({ durable: true }),
      mergeSnapshot: vi.fn().mockResolvedValue({ durable: true }),
    } as unknown as Repository;
    const result = await syncParentLearning(repo, "token", 48901);

    expect(repo.importLexicon).toHaveBeenCalledOnce();
    const snapshot = vi.mocked(repo.mergeSnapshot).mock.calls[0][0];
    expect(() => validateSnapshot(snapshot)).not.toThrow();
    expect(snapshot.attempts).toHaveLength(1);
    expect(snapshot.attempts[0].outcome).toBe("incorrect");
    expect(snapshot.rewards.goalMetDates).toHaveLength(1);
    expect(result.studiedWords).toBe(1);
    expect(result.currentStreakDays).toBe(3);
    expect(result.cumulativeStudyDays).toBe(1);
  });

  it("有效日支持日历日期和秒时间戳，历史导入不计入今天的拼写目标", async () => {
    const repo = {
      read: vi.fn().mockResolvedValue({ customLexicons: [] }),
      importLexicon: vi.fn(),
      mergeSnapshot: vi.fn(),
    } as unknown as Repository;
    const today = localDate();
    vi.mocked(api.fetchLearningHistory).mockResolvedValue([
      { id: 1, learningDate: 20250104, learningDateTime: 0, hasEffectiveLearning: 1 },
      { id: 2, learningDate: 0, learningDateTime: Date.UTC(2025,0,4,19)/1000, timeZoneName:"Asia/Shanghai", hasEffectiveLearning: 1 },
      { id: 3, learningDate: 20250230, learningDateTime: 0, hasEffectiveLearning: 1 },
      { id: 4, learningDate: 0, learningDateTime: Date.now(), hasEffectiveLearning: 1 },
    ]);
    const result = await syncParentLearning(repo, "token", 48901);
    expect(result.effectiveDays).toBe(3);
    const snapshot = validateSnapshot(vi.mocked(repo.mergeSnapshot).mock.calls[0][0]);
    expect(snapshot.rewards.goalMetDates).toEqual(["2025-01-04","2025-01-05"]);
    expect(snapshot.attempts[0].localDate).toBe(today);
    snapshot.preferences.dailyGoal = 1;
    expect(dailySelection(snapshot, [], today).doneCount).toBe(0);
    expect(updateRewardsAfterAttempt(snapshot,today).rewards.goalMetDates).not.toContain(today);
  });
});

describe("家长端 API 拆包", () => {
  it("code 非 0 时抛出带服务消息的异常", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        status: 200,
        ok: true,
        json: async () => ({ code: 500, message: "验证码错误", data: null }),
      }),
    );
    await expect(api.signInWithPhone({
      phone: "13811116666",
      code: "0000",
    })).rejects.toMatchObject({ message: "验证码错误", code: 500 });
    vi.unstubAllGlobals();
  });
});
