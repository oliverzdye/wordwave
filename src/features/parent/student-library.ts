import { accountRequest, checkCancelled } from "./account-request";
import { z } from "zod";
import { parseLexicon } from "../../content/schema";
import type { Entry } from "../../content/types";

const defaultBase = "https://api.qa.pollyapi.cn/lms";
const prefix = "custom:lms-";
const serviceError = "学生端词库暂时无法加载，请重试。";
const courseServiceError = "这门课程的词条暂时取不到，请稍后重试。";
class StudentServiceUnavailable extends Error {}

const loginError = "学生端词库需要重新登录，请到「我的」重新登录。";

export type StudentAccess = {
  accountId: number;
  studentId: number;
  token: string;
};
export type StudentCourse = { id: string; code: string; title: string };

export const isStudentLibrary = (id: string) => id.startsWith(prefix);
export const studentLibraryScope = ({ accountId, studentId }: StudentAccess) =>
  `${prefix}${accountId}-${studentId}-`;

const text = z.string().trim().min(1).max(300);
const optionalText = z.string().trim().max(300).nullish().catch(undefined);
const optionalMedia = z.string().trim().max(4096).nullish().catch(undefined);
const index = z.number().int().nullish().catch(undefined);
const courseSchema = z.object({
  courseCode: text,
  courseName: optionalText,
  courseLevelName: optionalText,
  sort: index,
});
const studentIndexSchema = z.object({
  courseList: z.array(courseSchema.extend({ levelName: optionalText })),
});
const unitSchema = z.object({
  unitCode: text,
  unitName: optionalText,
  index,
  lessons: z.array(z.object({ lessonCode: text, index })).nullish(),
});
const wordSchema = z.object({
  id: z.number().int(),
  name: text,
  cnName: text,
  cardImg: optionalMedia,
  audioEn: optionalMedia,
  sentence: optionalText,
  sentenceCn: optionalText,
  sentenceVo: z
    .object({ sentence: optionalText, sentenceCn: optionalText })
    .nullish()
    .catch(undefined),
});
const envelopeSchema = z.object({
  code: z.number().optional(),
  success: z.boolean().optional(),
  data: z.unknown(),
});

function lmsUrl(path: string, query?: Record<string, string>) {
  const base = (
    import.meta.env.VITE_STUDENT_API_BASE_URL?.trim() || defaultBase
  ).replace(/\/+$/, "");
  const url = new URL(`${base}/${path}`);
  if (query) url.search = new URLSearchParams(query).toString();
  return url;
}

async function getData<T>(
  access: StudentAccess,
  url: URL,
  schema: z.ZodType<T>,
  signal: AbortSignal,
  empty: unknown,
) {
  checkCancelled(signal);
  try {
    const { response, data } = await accountRequest(url, {
      headers: {
        "user-token": access.token,
        "access-student-id": String(access.studentId),
      },
      signal,
    });
    if (response.status === 401 || response.status === 403)
      throw new Error(loginError);
    if (response.status >= 500)
      throw new StudentServiceUnavailable(serviceError);
    if (!response.ok) throw new Error(serviceError);
    const payload = envelopeSchema.parse(data);
    if (payload.code === 401 || payload.code === 403)
      throw new Error(loginError);
    if (payload.code != null && payload.code >= 500 && payload.code <= 599)
      throw new StudentServiceUnavailable(serviceError);
    if (
      payload.success === false ||
      (payload.code == null
        ? payload.success !== true
        : ![0, 200].includes(payload.code))
    )
      throw new Error(serviceError);
    return schema.parse(payload.data ?? empty);
  } catch (error) {
    checkCancelled(signal);
    if (error instanceof StudentServiceUnavailable) throw error;
    throw new Error(
      error instanceof Error && error.message === loginError
        ? loginError
        : serviceError,
    );
  }
}

function getList<T>(
  access: StudentAccess,
  url: URL,
  schema: z.ZodType<T>,
  signal: AbortSignal,
) {
  return getData(access, url, z.array(schema), signal, []);
}

function sorted<T>(items: T[], order: (item: T) => number | null | undefined) {
  return [...items].sort(
    (a, b) =>
      (order(a) ?? Number.MAX_SAFE_INTEGER) -
      (order(b) ?? Number.MAX_SAFE_INTEGER),
  );
}

async function fingerprint(value: string) {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value),
  );
  return Array.from(new Uint8Array(digest).subarray(0, 12), (n) =>
    n.toString(16).padStart(2, "0"),
  ).join("");
}

export async function loadStudentCourses(
  access: StudentAccess,
  signal: AbortSignal,
) {
  let rows: z.infer<typeof courseSchema>[];
  try {
    rows = await getList(
      access,
      lmsUrl("learner/words/course"),
      courseSchema,
      signal,
    );
  } catch (error) {
    if (!(error instanceof StudentServiceUnavailable)) throw error;
    const { courseList } = await getData(
      access,
      lmsUrl("learner_index/course_list"),
      studentIndexSchema,
      signal,
      { courseList: [] },
    );
    rows = courseList.map((course) => ({
      ...course,
      courseLevelName: course.levelName,
    }));
  }
  const unique = new Map<string, z.infer<typeof courseSchema>>();
  for (const row of sorted(rows, (course) => course.sort)) {
    if (!unique.has(row.courseCode)) unique.set(row.courseCode, row);
  }
  return Promise.all(
    [...unique.values()].map(async (row): Promise<StudentCourse> => {
      const title = row.courseName || row.courseLevelName || "课程词库";
      return {
        id: studentLibraryScope(access) + (await fingerprint(row.courseCode)),
        code: row.courseCode,
        title:
          row.courseLevelName && !title.includes(row.courseLevelName)
            ? `${title} · ${row.courseLevelName}`.slice(0, 300)
            : title,
      };
    }),
  );
}

function httpsMedia(value: string | null | undefined) {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password)
      return url.href;
  } catch {
    return undefined;
  }
}

export async function loadStudentCourse(
  access: StudentAccess,
  course: StudentCourse,
  signal: AbortSignal,
) {
  const structureUrl = lmsUrl("learner/words/course/structure", {
    courseCode: course.code,
  });
  const structure = await getList(access, structureUrl, unitSchema, signal);
  const rows = sorted(structure, (unit) => unit.index);
  const lessonCodes = [
    ...new Set(
      rows.flatMap((unit) =>
        sorted(unit.lessons ?? [], (lesson) => lesson.index).map(
          (lesson) => lesson.lessonCode,
        ),
      ),
    ),
  ];
  const byLesson = new Map<string, Awaited<ReturnType<typeof loadLesson>>>();
  function loadLesson(lessonCode: string) {
    return getList(
      access,
      lmsUrl("learner/words/lesson/words", { lessonCode }),
      wordSchema,
      signal,
    );
  }
  for (let offset = 0; offset < lessonCodes.length; offset += 6) {
    await Promise.all(
      lessonCodes.slice(offset, offset + 6).map(async (code) => {
        byLesson.set(code, await loadLesson(code));
      }),
    );
  }

  const units = [];
  const entries: Entry[] = [];
  const seenUnits = new Set<string>();
  for (const row of rows) {
    if (seenUnits.has(row.unitCode)) continue;
    seenUnits.add(row.unitCode);
    const unitId = `unit-${await fingerprint(row.unitCode)}`;
    const seenWords = new Set<number>();
    for (const lesson of sorted(row.lessons ?? [], (item) => item.index)) {
      for (const word of byLesson.get(lesson.lessonCode) ?? []) {
        if (seenWords.has(word.id)) continue;
        seenWords.add(word.id);
        const context = word.sentenceVo?.sentence || word.sentence;
        const contextTranslation = word.sentenceVo?.sentence
          ? word.sentenceVo.sentenceCn ||
            (word.sentence === context ? word.sentenceCn : undefined)
          : word.sentenceCn;
        entries.push({
          id: `${course.id}:${unitId}:${word.id}`,
          bookId: null,
          unitId,
          order: entries.length,
          english: word.name,
          chinese: word.cnName,
          ...(context ? { context } : {}),
          ...(context && contextTranslation ? { contextTranslation } : {}),
          imageUrl: httpsMedia(word.cardImg),
          audioUrl: httpsMedia(word.audioEn),
          acceptedAnswers: [],
          casePolicy: /^[A-Z]/.test(word.name) ? "exact" : "insensitive",
          kind: /\s/.test(word.name) ? "phrase" : "word",
          source: {
            url: structureUrl.origin + structureUrl.pathname,
            page: null,
          },
          audit: "draft",
        });
      }
    }
    if (seenWords.size)
      units.push({
        id: unitId,
        title: row.unitName || `单元 ${units.length + 1}`,
        order: units.length,
      });
  }
  if (!entries.length) throw new Error("这个课程暂时没有可学习的词。");
  checkCancelled(signal);
  return parseLexicon({
    schemaVersion: 1,
    id: course.id,
    origin: "custom",
    contentVersion: `lms-${await fingerprint(
      JSON.stringify({
        title: course.title,
        units,
        entries,
      }),
    )}`,
    title: course.title,
    book: null,
    units,
    entries,
  });
}

export function studentLibraryMessage(error: unknown, course = false) {
  if (course && error instanceof StudentServiceUnavailable)
    return courseServiceError;
  if (
    error instanceof Error &&
    [loginError, "这个课程暂时没有可学习的词。"].includes(error.message)
  )
    return error.message;
  return serviceError;
}
