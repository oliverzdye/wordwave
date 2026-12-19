/**
 * 把家长端接口的数据适配成本项目的词库与学习快照。
 * 词库来自 `/exam/query`，学习数据来自 `/wordCamp/*`。
 */
import type { Entry, Lexicon } from "../../content/types";
import { parseLexicon } from "../../content/schema";
import { localDate } from "../../learning/review";
import type { Attempt, Session } from "../../learning/types";
import type { Repository } from "../../storage/repository";
import type { Snapshot } from "../../storage/types";
import { emptySnapshot, equal } from "../../storage/types";
import * as api from "./parent-api";

const levels = ["lv1", "lv2", "lv3"] as const;

const properNouns = new Set([
  "I", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday",
  "January", "February", "March", "April", "May", "June", "July", "August",
  "September", "October", "November", "December",
]);

function isUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function versionOf(seed: string): string {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i++) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `parent-${(hash >>> 0).toString(36)}`;
}

function makeEntry(
  lexiconId: string,
  unitId: string,
  order: number,
  english: string,
  chinese: string,
  sourceUrl: string,
  page: string | null,
  media?: { imageUrl?: string | null; audioUrl?: string | null },
): Entry {
  const trimmed = english.trim();
  return {
    id: `${lexiconId}:${unitId}:${order}`,
    bookId: null,
    unitId,
    order,
    english: trimmed,
    chinese: chinese.trim() || trimmed,
    acceptedAnswers: [],
    casePolicy:
      properNouns.has(trimmed) || /^[A-Z]/.test(trimmed) ? "exact" : "insensitive",
    ...(isUrl(media?.imageUrl) ? { imageUrl: media!.imageUrl! } : {}),
    ...(isUrl(media?.audioUrl) ? { audioUrl: media!.audioUrl! } : {}),
    kind: trimmed.includes(" ") ? "phrase" : "word",
    source: { url: sourceUrl, page },
    audit: "draft",
  };
}

/** 用项目内置词库给远端单词补中文释义。 */
export function chineseLookup(lexicons: Lexicon[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const lexicon of lexicons) {
    for (const entry of lexicon.entries) {
      const key = entry.english.trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, entry.chinese.trim());
    }
  }
  return map;
}

/** `/exam/query` → 可直接选来练习的自定义词库（每个 level 一本）。 */
export function buildExamLexicon(
  level: string,
  groups: api.ExamGroup[],
  lookup: Map<string, string>,
): Lexicon {
  const id = `custom:parent-${level}`;
  const seen = new Set<string>();
  const sourceUrl = `${api.parentBaseUrl()}/exam/query?level=${level}`;
  const entries: Entry[] = [];
  groups.forEach((group, groupIndex) => {
    const unitId = `unit-${groupIndex + 1}`;
    for (const word of group.words ?? []) {
      const key = word.wordName.trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      entries.push(
        makeEntry(
          id,
          unitId,
          entries.length + 1,
          word.wordName,
          lookup.get(key) ?? word.wordName,
          sourceUrl,
          group.groupName || `第 ${groupIndex + 1} 组`,
          {
            imageUrl: word.wordImageUrl,
            audioUrl: word.wordFemaleVoiceUrl || word.wordMaleVoiceUrl,
          },
        ),
      );
    }
  });
  for (const entry of entries) entry.id = `${id}:${versionOf(entry.english.toLowerCase())}`;
  const units = groups.map((group, index) => ({
    id: `unit-${index + 1}`,
    title: group.groupName || `第 ${index + 1} 组`,
    order: index + 1,
  })).filter((unit) => entries.some((entry) => entry.unitId === unit.id));
  return {
    schemaVersion: 1,
    id,
    origin: "custom",
    contentVersion: versionOf(JSON.stringify([units, entries])),
    title: `在线词库 · ${level}`,
    book: null,
    units,
    entries,
  };
}

function uniqueWords(words: api.WordSituation[]) {
  const seen = new Set<number>();
  return words.filter((word) => {
    if (!Number.isSafeInteger(word?.wordId) || word.wordId <= 0 ||
        typeof word.word !== "string" || !word.word.trim() || seen.has(word.wordId)) return false;
    seen.add(word.wordId);
    return true;
  });
}

/** `/wordCamp/queryWordStudySituation` → 家长端在学词表。 */
export function buildWordCampLexicon(words: api.WordSituation[], studentId: number): Lexicon {
  const id = `custom:parent-wordcamp-${studentId}`;
  const sourceUrl = `${api.parentBaseUrl()}/wordCamp/queryWordStudySituation?studentId=${studentId}`;
  const entries = uniqueWords(words).map((word, index) => ({
      ...makeEntry(
        id,
        "all",
        index + 1,
        word.word,
        word.wordCn || word.word,
        sourceUrl,
        null,
        { imageUrl: word.wordImageUrl, audioUrl: word.wordAudioUrl },
      ),
      id: `${id}:word-${word.wordId}`,
    }));
  return {
    schemaVersion: 1,
    id,
    origin: "custom",
    contentVersion: versionOf(JSON.stringify(entries)),
    title: "在学单词",
    book: null,
    units: [{ id: "all", title: "在学单词", order: 1 }],
    entries,
  };
}

/** 远端词表变化时按版本更新，避免重复导入触发同 ID 冲突。 */
async function upsertLexicon(repo: Repository, value: Lexicon, current: Snapshot) {
  const lexicon = parseLexicon(value);
  const existing = current.customLexicons.find((item) => item.id === lexicon.id);
  // Previous builds used positional IDs. Keep those IDs attached to the same
  // words, including after reordering, to preserve favorites and progress.
  if (existing) {
    const legacy = new Map<string, string>();
    for (const entry of existing.entries)
      if (/:\d+$/.test(entry.id)) legacy.set(entry.english, entry.id);
    for (const entry of lexicon.entries) {
      const id = legacy.get(entry.english);
      if (id) {
        entry.id = id;
        legacy.delete(entry.english);
      }
    }
  }
  if (!existing) {
    await repo.importLexicon(lexicon);
  } else if (!equal(existing, { ...lexicon, contentVersion: existing.contentVersion })) {
    await repo.updateLexicon(lexicon, existing.contentVersion);
  } else return existing;
  return lexicon;
}

export interface ParentSyncResult {
  studentId: number;
  lexiconId: string;
  words: number;
  studiedWords: number;
  effectiveDays: number;
  cumulativeStudyDays: number;
  currentStreakDays: number;
}

// The history service can supply a calendar day or a Unix timestamp.
// Never interpret e.g. 20261218 as milliseconds since the Unix epoch.
function historyDate(item: api.LearningHistoryItem) {
  for (const value of [item.learningDateTime, item.learningDate]) {
    if (!Number.isSafeInteger(value) || value <= 0) continue;
    const digits = String(value);
    if (digits.length === 8) {
      const day = [digits.slice(0, 4), digits.slice(4, 6), digits.slice(6)].join("-");
      const date = new Date(day + "T12:00:00Z");
      if (Number.isFinite(date.getTime()) && date.toISOString().startsWith(day)) return day;
      continue;
    }
    if (digits.length !== 10 && digits.length !== 13) continue;
    const date = new Date(value * (digits.length === 10 ? 1000 : 1));
    if (item.timeZoneName) {
      try {
        return new Intl.DateTimeFormat("sv-SE", {
          timeZone: item.timeZoneName, year: "numeric", month: "2-digit", day: "2-digit",
        }).format(date);
      } catch { /* Ignore invalid time zones and use the device calendar. */ }
    }
    return localDate(date);
  }
}

/**
 * 登录后同步老用户学习数据：在学词表 + 已学单词记录 + 有效学习日。
 * 远端没有对应记录时只导入词表，不写入空的 attempts，避免覆盖本机数据。
 */
export async function syncParentLearning(
  repo: Repository,
  token: string,
  studentId: number,
): Promise<ParentSyncResult> {
  const words = uniqueWords((await api.fetchWordSituation(token, studentId)) ?? []);
  const current = await repo.read();
  const incoming = buildWordCampLexicon(words, studentId);
  const lexicon = words.length ? await upsertLexicon(repo, incoming, current) : incoming;
  // Imported answers are immutable. Retrying a partial import must not change
  // the session, date or content version of an already saved answer.
  const imported = new Set((current.attempts ?? []).map(({ id }) => id));
  const attemptId = (word: api.WordSituation) => `parent-import:${studentId}:${word.wordId}`;
  const studied = words.filter((word) => word.studyStatus > 0 && !imported.has(attemptId(word))).slice(0, 60);
  const details = await Promise.all(
    studied.map(async (word) => {
      try {
        const detail = await api.fetchWordDetail(token, studentId, word.wordId);
        return Number.isFinite(detail?.evaluationResults) ? { word, detail } : null;
      } catch {
        return null;
      }
    }),
  );
  const history = await api.fetchLearningHistory(token, studentId).catch(() => []);
  const today = localDate();
  const days = [
    ...new Set(
      history
        .filter((item) => item.hasEffectiveLearning === 1)
        .map(historyDate)
        .filter((day): day is string => !!day && day <= today),
    ),
  ].sort();
  // There is no per-word timestamp. Use the latest effective day for review
  // scheduling, but only actual spelling answers can complete today's goal.
  const answeredAt = new Date(`${days.at(-1) ?? today}T12:00:00Z`).toISOString();
  const sessionId = `parent-import:${studentId}:batch:${versionOf(
    details.flatMap((item) => item ? [item.word.wordId] : []).join("|"),
  )}`;
  const attempts: Attempt[] = details
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .map(({ word, detail }) => {
      const incorrect = detail.evaluationResults > 0;
      return {
        id: attemptId(word),
        sessionId,
        entryId: lexicon.entries[words.indexOf(word)].id,
        lexiconId: lexicon.id,
        contentVersion: lexicon.contentVersion,
        answeredAt,
        localDate: answeredAt.slice(0, 10),
        outcome: incorrect ? "incorrect" : "independent",
        answer: detail.word || word.word,
        correctness: incorrect ? "incorrect" : "correct",
        help: "none",
        targetMatched: !incorrect,
      };
    });
  if (attempts.length || days.length) {
    const sessions: Session[] = attempts.length
      ? [
          {
            id: sessionId,
            lexiconId: lexicon.id,
            contentVersion: lexicon.contentVersion,
            queue: attempts.map((attempt) => attempt.entryId),
            index: attempts.length,
            answers: attempts,
            assisted: false,
            phase: "finished",
          },
        ]
      : [];
    const incoming: Snapshot = {
      ...emptySnapshot(),
      attempts,
      sessions,
      rewards: { goalMetDates: days.filter(day => day < today) },
    };
    await repo.mergeSnapshot(incoming);
  }
  const cumulative = await api.fetchCumulativeData(token, studentId).catch(() => null);
  const streak = await api.fetchStreak(token, studentId).catch(() => null);
  return {
    studentId,
    lexiconId: lexicon.id,
    words: words.length,
    studiedWords: words.filter((word) => imported.has(attemptId(word))).length + attempts.length,
    effectiveDays: days.length,
    cumulativeStudyDays: cumulative?.cumulativeStudyDays ?? 0,
    currentStreakDays: streak?.userStreak?.currentStreakDays ?? 0,
  };
}

/** `/exam/query` → 家长端分级词库，导入后自动出现在「选择词库」里。 */
export async function loadParentWordBank(
  repo: Repository,
  token: string,
  localLexicons: Lexicon[],
): Promise<{ levels: string[]; words: number }> {
  const lookup = chineseLookup(localLexicons);
  let words = 0;
  const imported: string[] = [];
  for (const level of levels) {
    const groups = await api.fetchExamGroups(token, level);
    if (!groups.length) continue;
    const lexicon = buildExamLexicon(level, groups, lookup);
    if (!lexicon.entries.length) continue;
    await upsertLexicon(repo, lexicon, await repo.read());
    words += lexicon.entries.length;
    imported.push(level);
  }
  return { levels: imported, words };
}
