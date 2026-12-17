import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import {
  pullSnapshot,
  pushSnapshot,
  requestPasswordReset,
  RevisionConflictError,
  signInWithPassword,
  signUpWithPassword,
  SyncError,
} from "../../src/storage/supabase";
import { SNAPSHOT_SCHEMA_VERSION } from "../../src/storage/backup";
import { emptySnapshot } from "../../src/storage/types";
import { userMessage } from "../../src/app/messages";

it("登录凭证错误在界面保留明确提示", async () => {
  const client = authClient({ signInWithPassword: vi.fn().mockResolvedValue({
    data: { user: null, session: null },
    error: { message: "Invalid login credentials" },
  }) });
  const error = await signInWithPassword(client, "user@example.com", "wrong-password").catch(e => e);
  expect(userMessage(error, "登录失败，请稍后重试。")).toBe("邮箱或密码不正确，请重新输入。");
});

it("未知认证错误不向界面泄露服务端原文", async () => {
  const client = authClient({ signInWithPassword: vi.fn().mockResolvedValue({
    data: { user: null, session: null },
    error: { message: "internal database detail" },
  }) });
  const error = await signInWithPassword(client, "user@example.com", "password").catch(e => e);
  expect(userMessage(error, "登录失败，请稍后重试。")).toBe("登录失败，请稍后重试。");
});

function authClient(auth: object): SupabaseClient {
  return { auth } as unknown as SupabaseClient;
}

function syncClient(
  result: { data: { revision: number } | null; error: null },
  userId = "user-1",
) {
  const getSession = vi.fn().mockResolvedValue({
    data: { session: { user: { id: userId } } },
    error: null,
  });
  const maybeSingle = vi.fn().mockResolvedValue(result);
  const select = vi.fn().mockReturnValue({ maybeSingle });
  const eq = vi.fn();
  const builder = { eq, select };
  eq.mockReturnValue(builder);
  const insert = vi.fn().mockReturnValue({ select });
  const update = vi.fn().mockReturnValue(builder);
  const from = vi.fn().mockReturnValue({ insert, update });
  const client = {
    auth: { getSession },
    from,
  } as unknown as SupabaseClient;
  return { client, from, insert, update, eq, select, maybeSingle };
}

it("注册时邮箱 trim 并转小写，密码原样传递", async () => {
  const user = { id: "user-1" };
  const signUp = vi.fn().mockResolvedValue({
    data: { user, session: { access_token: "token" } },
    error: null,
  });
  const password = "  Secret Pass  ";

  await expect(
    signUpWithPassword(
      authClient({ signUp }),
      "  Mixed@Example.COM \n",
      password,
    ),
  ).resolves.toBe(user);
  expect(signUp).toHaveBeenCalledWith({
    email: "mixed@example.com",
    password,
  });
});

it("登录时邮箱 trim 并转小写，密码原样传递", async () => {
  const user = { id: "user-1" };
  const signInWithPasswordMock = vi.fn().mockResolvedValue({
    data: { user, session: { access_token: "token" } },
    error: null,
  });
  const password = "  P@ss word\t";

  await expect(
    signInWithPassword(
      authClient({ signInWithPassword: signInWithPasswordMock }),
      "  USER@Example.Com  ",
      password,
    ),
  ).resolves.toBe(user);
  expect(signInWithPasswordMock).toHaveBeenCalledWith({
    email: "user@example.com",
    password,
  });
});

it("注册后没有 session 时抛出 SyncError", async () => {
  const signUp = vi.fn().mockResolvedValue({
    data: { user: { id: "user-1" }, session: null },
    error: null,
  });

  await expect(
    signUpWithPassword(authClient({ signUp }), "user@example.com", "secret"),
  ).rejects.toBeInstanceOf(SyncError);
});

it("找回密码使用当前 origin 的设置页 redirect", async () => {
  const resetPasswordForEmail = vi.fn().mockResolvedValue({ error: null });

  await expect(
    requestPasswordReset(
      authClient({ resetPasswordForEmail }),
      "  User@Example.COM ",
    ),
  ).resolves.toBeUndefined();
  expect(resetPasswordForEmail).toHaveBeenCalledWith("user@example.com", {
    redirectTo: `${window.location.origin}/#settings`,
  });
});

it("首次上传使用 insert 并写入 revision 1", async () => {
  const snapshot = emptySnapshot();
  const { client, from, insert, update, eq, select, maybeSingle } = syncClient({
    data: { revision: 1 },
    error: null,
  });

  await expect(
    pushSnapshot(client, snapshot, null, "user-1"),
  ).resolves.toBe(1);
  expect(from).toHaveBeenCalledWith("sync_documents");
  expect(insert).toHaveBeenCalledWith({
    user_id: "user-1",
    content: { schemaVersion: SNAPSHOT_SCHEMA_VERSION, snapshot },
    revision: 1,
    updated_at: expect.any(String),
  });
  expect(update).not.toHaveBeenCalled();
  expect(eq).not.toHaveBeenCalled();
  expect(select).toHaveBeenCalledWith("revision");
  expect(maybeSingle).toHaveBeenCalledOnce();
});

it("已有云端版本时按用户和 base revision 条件 update", async () => {
  const snapshot = emptySnapshot();
  const { client, insert, update, eq, select } = syncClient({
    data: { revision: 8 },
    error: null,
  });

  await expect(pushSnapshot(client, snapshot, 7, "user-1")).resolves.toBe(8);
  expect(update).toHaveBeenCalledWith({
    user_id: "user-1",
    content: { schemaVersion: SNAPSHOT_SCHEMA_VERSION, snapshot },
    revision: 8,
    updated_at: expect.any(String),
  });
  expect(eq).toHaveBeenNthCalledWith(1, "user_id", "user-1");
  expect(eq).toHaveBeenNthCalledWith(2, "revision", 7);
  expect(select).toHaveBeenCalledWith("revision");
  expect(insert).not.toHaveBeenCalled();
});

it("条件 update 影响 0 行时抛出 RevisionConflictError", async () => {
  const { client } = syncClient({ data: null, error: null });

  await expect(
    pushSnapshot(client, emptySnapshot(), 3, "user-1"),
  ).rejects.toBeInstanceOf(RevisionConflictError);
});

it("expectedUserId 不匹配时 push 和 pull 均拒绝且不访问云端", async () => {
  const { client, from } = syncClient(
    { data: null, error: null },
    "current-user",
  );

  await expect(
    pushSnapshot(client, emptySnapshot(), null, "expected-user"),
  ).rejects.toThrow("账号已切换，本次同步已取消。");
  await expect(pullSnapshot(client, "expected-user")).rejects.toThrow(
    "账号已切换，本次同步已取消。",
  );
  expect(from).not.toHaveBeenCalled();
});

function pullClient(content: unknown, revision = 3, userId = "user-1") {
  const maybeSingle = vi.fn().mockResolvedValue({
    data: { content, revision, updated_at: "2026-01-01T00:00:00.000Z" },
    error: null,
  });
  const eq = vi.fn().mockReturnValue({ maybeSingle });
  const select = vi.fn().mockReturnValue({ eq });
  const from = vi.fn().mockReturnValue({ select });
  const client = {
    auth: {
      getSession: vi.fn().mockResolvedValue({
        data: { session: { user: { id: userId } } },
        error: null,
      }),
    },
    from,
  } as unknown as SupabaseClient;
  return { client, from };
}

it("旧客户端写入的裸快照仍可读取，新字段用默认值补齐", async () => {
  const legacy = structuredClone(emptySnapshot()) as unknown as Record<
    string,
    unknown
  >;
  delete legacy.favorites;
  delete (legacy.preferences as Record<string, unknown>).reviewScope;
  delete (legacy.preferences as Record<string, unknown>).selectionUpdatedAt;
  const { client } = pullClient(legacy);

  const result = await pullSnapshot(client, "user-1");
  expect(result?.revision).toBe(3);
  expect(result?.snapshot.favorites).toEqual([]);
  expect(result?.snapshot.preferences.reviewScope).toBe("current");
  expect(result?.snapshot.preferences.selectionUpdatedAt).toBeNull();
});

it("带版本标记的云端内容按当前版本读取", async () => {
  const snapshot = emptySnapshot();
  snapshot.favorites = ["entry-1"];
  const { client } = pullClient({
    schemaVersion: SNAPSHOT_SCHEMA_VERSION,
    snapshot,
  });

  const result = await pullSnapshot(client, "user-1");
  expect(result?.snapshot.favorites).toEqual(["entry-1"]);
});

it("云端版本高于本客户端时拒绝读取，不把它当成数据损坏", async () => {
  const { client } = pullClient({
    schemaVersion: SNAPSHOT_SCHEMA_VERSION + 1,
    snapshot: emptySnapshot(),
  });

  await expect(pullSnapshot(client, "user-1")).rejects.toThrow(
    "云端记录来自更新的版本，请刷新页面完成更新后再同步。",
  );
});

it("版本标记缺失或不是整数时同样拒绝", async () => {
  const { client } = pullClient({
    schemaVersion: "3",
    snapshot: emptySnapshot(),
  });

  await expect(pullSnapshot(client, "user-1")).rejects.toThrow(
    "云端记录来自更新的版本，请刷新页面完成更新后再同步。",
  );
});

it("裸快照出现未知字段时按版本不兼容处理", async () => {
  const { client } = pullClient({
    ...emptySnapshot(),
    futureField: true,
  });

  await expect(pullSnapshot(client, "user-1")).rejects.toThrow(
    "云端记录来自更新的版本，请刷新页面完成更新后再同步。",
  );
});
