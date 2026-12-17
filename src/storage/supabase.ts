import {
  createClient,
  type AuthChangeEvent,
  type Session,
  type SupabaseClient,
  type User,
} from "@supabase/supabase-js";
import {
  SNAPSHOT_SCHEMA_VERSION,
  validateSnapshot,
} from "./backup";
import { UserMessageError } from "../app/messages";
import type { Snapshot } from "./types";

export class SyncError extends Error {}
export class RevisionConflictError extends SyncError {}

export interface SyncSnapshot {
  snapshot: Snapshot;
  revision: number;
  updatedAt: string;
}

const NEWER_VERSION_MESSAGE =
  "云端记录来自更新的版本，请刷新页面完成更新后再同步。";

/**
 * 云端文档内容带显式版本标记；旧客户端写入的是裸快照，两种都要能读。
 * 读到更高版本或无法识别的结构时只报错，不合并也不上传，避免用旧结构
 * 覆盖新结构的数据。
 */
function readEnvelope(value: unknown): {
  schemaVersion: unknown;
  snapshot: unknown;
} | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  if (!("schemaVersion" in record) || !("snapshot" in record)) return null;
  return { schemaVersion: record.schemaVersion, snapshot: record.snapshot };
}

function parseCloudSnapshot(value: unknown): Snapshot {
  try {
    return validateSnapshot(value);
  } catch (error) {
    // strict schema 遇到未知键说明云端由更新的版本写入，不是数据损坏。
    const issues = (error as { issues?: { code?: string }[] }).issues;
    if (issues?.some((issue) => issue.code === "unrecognized_keys"))
      throw new SyncError(NEWER_VERSION_MESSAGE);
    throw new SyncError("云端数据损坏：" + (error as Error).message);
  }
}

export function decodeCloudContent(content: unknown): Snapshot {
  const envelope = readEnvelope(content);
  if (!envelope) return parseCloudSnapshot(content);
  const version = envelope.schemaVersion;
  if (
    typeof version !== "number" ||
    !Number.isInteger(version) ||
    version < 1 ||
    version > SNAPSHOT_SCHEMA_VERSION
  )
    throw new SyncError(NEWER_VERSION_MESSAGE);
  return parseCloudSnapshot(envelope.snapshot);
}

export function createSupabase(): SupabaseClient | null {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !anonKey) return null;
  try {
    return createClient(url, anonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    });
  } catch {
    return null;
  }
}

// getSession 优先读取 Supabase 已持久化的会话；恢复失败不能当作主动退出。
export async function getCurrentUser(
  client: SupabaseClient,
): Promise<User | null> {
  const { data, error } = await client.auth.getSession();
  if (error && !data.session)
    throw new SyncError("暂时无法恢复登录状态，请联网后重新打开。");
  return data.session?.user ?? null;
}

function normalizeEmail(email: string) {
  return email.trim().toLowerCase();
}

function authenticationError(error: { message: string }): Error {
  if (error.message === "Invalid login credentials")
    return new UserMessageError("邮箱或密码不正确，请重新输入。");
  if (error.message.includes("User already registered"))
    return new UserMessageError("这个邮箱已注册，请直接登录。");
  return new SyncError(error.message);
}

export async function signUpWithPassword(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<User> {
  const { data, error } = await client.auth.signUp({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw authenticationError(error);
  if (!data.user || !data.session)
    throw new SyncError(
      "注册后尚未建立登录会话，请在 Supabase 中关闭 Confirm email 后重试。",
    );
  return data.user;
}

export async function signInWithPassword(
  client: SupabaseClient,
  email: string,
  password: string,
): Promise<User> {
  const { data, error } = await client.auth.signInWithPassword({
    email: normalizeEmail(email),
    password,
  });
  if (error) throw authenticationError(error);
  if (!data.user || !data.session)
    throw new SyncError("登录未建立有效会话，请重试。");
  return data.user;
}

export async function requestPasswordReset(
  client: SupabaseClient,
  email: string,
): Promise<void> {
  const { error } = await client.auth.resetPasswordForEmail(
    normalizeEmail(email),
    { redirectTo: window.location.origin + "/#settings" },
  );
  if (error) throw new SyncError("重设邮件暂时发送失败，请稍后重试。");
}

export async function updatePassword(
  client: SupabaseClient,
  password: string,
): Promise<void> {
  const { error } = await client.auth.updateUser({ password });
  if (error) throw new SyncError("密码重设失败，请重新打开邮件中的链接。");
}

export async function signOut(client: SupabaseClient): Promise<void> {
  const { error } = await client.auth.signOut();
  if (error) throw new SyncError("退出登录失败，请稍后重试。");
}

export function onAuthChange(
  client: SupabaseClient,
  cb: (
    user: User | null,
    session: Session | null,
    event: AuthChangeEvent,
  ) => void,
): () => void {
  const { data } = client.auth.onAuthStateChange((event, session) => {
    cb(session?.user ?? null, session, event);
  });
  return () => data.subscription.unsubscribe();
}

async function requireUser(
  client: SupabaseClient,
  expectedUserId?: string,
): Promise<User> {
  const { data, error } = await client.auth.getSession();
  if (error || !data.session?.user) throw new SyncError("登录状态已失效，请重新登录。");
  if (expectedUserId && data.session.user.id !== expectedUserId)
    throw new SyncError("账号已切换，本次同步已取消。");
  return data.session.user;
}

// revision 为 null 时只允许 INSERT；已有文档只允许基于原 revision 原子 UPDATE。
export async function pushSnapshot(
  client: SupabaseClient,
  snapshot: Snapshot,
  baseRevision: number | null,
  expectedUserId?: string,
): Promise<number> {
  const user = await requireUser(client, expectedUserId);
  const validated = validateSnapshot(snapshot);
  const nextRevision = (baseRevision ?? 0) + 1;
  const value = {
    user_id: user.id,
    content: {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      snapshot: validated,
    },
    revision: nextRevision,
    updated_at: new Date().toISOString(),
  };
  if (baseRevision === null) {
    const { data, error } = await client
      .from("sync_documents")
      .insert(value)
      .select("revision")
      .maybeSingle();
    if (error?.code === "23505") throw new RevisionConflictError("云端版本已变化");
    if (error) throw new SyncError("上传失败：" + error.message);
    if (!data) throw new RevisionConflictError("云端已有更新版本");
    return data.revision as number;
  }
  const { data, error } = await client
    .from("sync_documents")
    .update(value)
    .eq("user_id", user.id)
    .eq("revision", baseRevision)
    .select("revision")
    .maybeSingle();
  if (error) throw new SyncError("上传失败：" + error.message);
  if (!data) throw new RevisionConflictError("云端版本已变化");
  return data.revision as number;
}

export async function pullSnapshot(
  client: SupabaseClient,
  expectedUserId?: string,
): Promise<SyncSnapshot | null> {
  const user = await requireUser(client, expectedUserId);
  const { data, error } = await client
    .from("sync_documents")
    .select("content, revision, updated_at")
    .eq("user_id", user.id)
    .maybeSingle();
  if (error) throw new SyncError("拉取失败：" + error.message);
  if (!data) return null;
  return {
    snapshot: decodeCloudContent(data.content),
    revision: data.revision as number,
    updatedAt: data.updated_at as string,
  };
}
