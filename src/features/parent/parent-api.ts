/**
 * 家长端 API 客户端。
 * 只调用 Swagger `/v2/api-docs` 中存在的 `/parent` 接口。
 * 登录返回 token 后，其它接口统一用 `user-token` 请求头传递。
 */
import { accountRequest } from "./account-request";
import { UserMessageError } from "../../app/messages";

const DEFAULT_BASE = "https://api.qa.sparkenglish.com/parent";
const TOKEN_KEY = "wordtide:parent-token";

export function parentBaseUrl(): string {
  return (import.meta.env?.VITE_PARENT_API_BASE_URL || DEFAULT_BASE).replace(/\/$/, "");
}

export class ParentApiError extends UserMessageError {
  constructor(
    message: string,
    readonly code: number,
  ) {
    super(message);
    this.name = "ParentApiError";
  }
}

const unavailable = "账号服务暂时不可用，请稍后重试。";
function requestFailure(code: number, message?: string) {
  if (code === 401 || code === 403)
    return new ParentApiError("登录已过期，请重新登录。", 401);
  if (code === 429)
    return new ParentApiError("操作太频繁，请稍后重试。", code);
  // Only map known product errors. Upstream text can contain diagnostics.
  if (message === "验证码错误" || message === "验证码已过期")
    return new ParentApiError(message, code);
  return new ParentApiError(unavailable, code);
}

interface Envelope<T> {
  code?: number;
  success?: boolean;
  message?: string;
  data?: T;
}

async function request<T>(
  path: string,
  options: { token?: string; method?: "GET" | "POST"; body?: unknown } = {},
): Promise<T> {
  const headers: Record<string, string> = { client: "2" };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  if (options.token) headers["user-token"] = options.token;
  let response: Response;
  let raw: unknown;
  try {
    ({response, data: raw} = await accountRequest(`${parentBaseUrl()}${path}`, {
      method: options.method ?? (options.body === undefined ? "GET" : "POST"),
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    }));
  } catch {
    throw new ParentApiError("无法连接账号服务，请检查网络后重试。", -1);
  }
  if (!response.ok) throw requestFailure(response.status);
  if (!raw || typeof raw !== "object") throw requestFailure(-2);
  const envelope = raw as Envelope<T>;
  const code = typeof envelope.code === "number" ? envelope.code : -2;
  if (
    envelope.success === false ||
    (envelope.code == null ? envelope.success !== true : ![0, 200].includes(code))
  )
    throw requestFailure(code, envelope.message);
  return envelope.data as T;
}

export interface ParentSession {
  token: string;
  userId: number;
  unionUserId?: number | null;
  nickName?: string | null;
  avatar?: string | null;
  register?: boolean;
}

export interface ParentStudent {
  id: number;
  userId?: number | null;
  nickName: string;
  avatar?: string | null;
  age?: number | null;
  unit?: number | null;
}

export interface ParentUser {
  id: number;
  nickName: string;
  phone?: string | null;
  phoneCode?: string | null;
  studentInfos?: ParentStudent[] | null;
}

export interface WordSituation {
  wordId: number;
  word: string;
  wordCn: string;
  wordImageUrl: string | null;
  wordAudioUrl: string | null;
  animationUrl: string | null;
  studyStatus: number;
}

export interface WordDetail {
  word: string;
  studyCount: number;
  readCount: number;
  evaluationResults: number;
}

export interface CumulativeData {
  cumulativeStudyDays: number;
  cumulativeStudyDuration: number;
  cumulativeStudyWords: number;
  cumulativeStudyLessons: number;
}

export interface StreakData {
  promptWords: string;
  userStreak: {
    studentId: number;
    currentStreakDays: number;
    lastLearningDate: number | null;
    streakStartDate: number | null;
  } | null;
}

export interface LearningHistoryItem {
  id: number;
  learningDate: number;
  learningDateTime: number;
  hasEffectiveLearning: number;
  timeZoneName?: string | null;
}

interface LearningHistoryPage {
  list?: LearningHistoryItem[] | null;
  total?: number;
  pages?: number;
}

export interface ExamWord {
  wordName: string;
  wordImageUrl: string;
  wordMaleVoiceUrl: string;
  wordFemaleVoiceUrl: string;
}

export interface ExamGroup {
  groupName: string;
  questionType: number;
  words: ExamWord[];
  correctWord?: ExamWord | null;
}

export interface AuthCodeResult {
  authCode: string | null;
  effectiveSeconds: number;
  expiredTime: number;
}

export function readParentToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function saveParentToken(token: string | null): void {
  try {
    if (token) localStorage.setItem(TOKEN_KEY, token);
    else localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* 隐私模式下无法写入 localStorage，不影响本次会话。 */
  }
}

/** 发送登录验证码。 */
export function sendSignCode(phone: string, countryCode = 86) {
  return request<AuthCodeResult>("/verify-code/sign", {
    method: "POST",
    body: {
      account: phone,
      accountType: 1,
      countryCode,
      phoneAuthCodeSendType: 1,
    },
  });
}

export function verifySignCode(phone: string, code: string, countryCode = 86) {
  return request<boolean>("/verify-code/verify", {
    method: "POST",
    body: {
      account: phone,
      accountType: 1,
      code,
      codeType: 1,
      countryCode,
    },
  });
}

export async function checkRegisterAllowed() {
  const allowed = await request<boolean>("/sign/checkAllowRegister");
  if (typeof allowed !== "boolean") throw requestFailure(-2);
  return allowed;
}

/** 手机号验证码登录；后端对未注册手机号会自动创建账号。 */
export async function signInWithPhone(options: {
  phone: string;
  code: string;
  countryCode?: number;
  nickName?: string;
}): Promise<ParentSession> {
  const body: Record<string, string | number> = {
    countryCode: options.countryCode ?? 86,
    phone: options.phone,
    verifyCode: options.code,
    type: 1,
  };
  if (options.nickName?.trim()) body.nickName = options.nickName.trim();
  const session = await request<ParentSession>("/sign/phone", { method: "POST", body });
  if (typeof session?.token !== "string" || !session.token.trim())
    throw requestFailure(-2);
  return session;
}

function studentsFrom(data: ParentStudent[] | null | undefined) {
  if (!Array.isArray(data)) throw requestFailure(-2);
  const seen = new Set<number>();
  return data.filter((item) => {
    if (!Number.isSafeInteger(item?.id) || item.id <= 0 || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).map((item, i) => ({
    ...item,
    nickName: typeof item.nickName === "string" && item.nickName.trim() || `学员 ${i + 1}`,
    avatar: typeof item.avatar === "string" && item.avatar.startsWith("https://") ? item.avatar : null,
    unit: Number.isSafeInteger(item.unit) ? item.unit : null,
    age: Number.isSafeInteger(item.age) ? item.age : null,
  }));
}

export async function fetchParentUser(token: string) {
  const user = await request<ParentUser>("/user/info", { token });
  if (!Number.isSafeInteger(user?.id) || user.id <= 0) throw requestFailure(-2);
  return {
    ...user,
    nickName: typeof user.nickName === "string" ? user.nickName : "",
    phone: typeof user.phone === "string" ? user.phone : undefined,
    studentInfos: studentsFrom(user.studentInfos ?? []),
  };
}

export async function fetchStudents(token: string): Promise<ParentStudent[]> {
  return studentsFrom(await request<ParentStudent[]>("/student/all/info", { token }));
}

export function fetchWordSituation(token: string, studentId: number) {
  return request<WordSituation[]>(
    `/wordCamp/queryWordStudySituation?studentId=${encodeURIComponent(studentId)}`,
    { token },
  );
}

export function fetchWordDetail(token: string, studentId: number, wordId: number) {
  return request<WordDetail>(
    `/wordCamp/queryWordStudySituationDetail?studentId=${studentId}&word=${wordId}`,
    { token },
  );
}

export function fetchCumulativeData(token: string, studentId: number) {
  return request<CumulativeData>(
    `/wordCamp/queryCumulativeData?studentId=${studentId}`,
    { token },
  );
}

export function fetchStreak(token: string, studentId: number) {
  return request<StreakData>(`/wordCamp/queryUserStreakStatus?studentId=${studentId}`, {
    token,
  });
}

export async function fetchLearningHistory(
  token: string,
  studentId: number,
  pageNum = 1,
  pageSize = 200,
): Promise<LearningHistoryItem[]> {
  const page = await request<LearningHistoryPage | null>(
    "/wordCamp/getUserLearningHistory",
    {
      token,
      method: "POST",
      body: { pageNum, pageSize, studentId },
    },
  );
  return page?.list ?? [];
}

export async function fetchExamGroups(token: string, level: string): Promise<ExamGroup[]> {
  const data = await request<ExamGroup[] | null>(
    `/exam/query?level=${encodeURIComponent(level)}`,
    { token },
  );
  return data ?? [];
}

export async function signOutParent(token: string | null): Promise<void> {
  if (!token) return;
  try {
    await request("/sign/out", { token, method: "POST" });
  } catch {
    // 本地退出不依赖服务端结果。
  }
}
