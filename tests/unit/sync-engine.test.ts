import type { SupabaseClient } from "@supabase/supabase-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SyncEngine, lastSyncKey } from "../../src/features/sync/sync-engine";
import {
  mergeSnapshots,
  type Repository,
  type RepositoryChange,
} from "../../src/storage/repository";
import {
  pullSnapshot,
  pushSnapshot,
  RevisionConflictError,
  SyncError,
} from "../../src/storage/supabase";
import {
  emptySnapshot,
  IntegrityError,
  type Snapshot,
} from "../../src/storage/types";

vi.mock("../../src/storage/supabase", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../src/storage/supabase")>();
  return {
    ...actual,
    pullSnapshot: vi.fn(),
    pushSnapshot: vi.fn(),
  };
});

const pull = vi.mocked(pullSnapshot);
const push = vi.mocked(pushSnapshot);
const client = {} as SupabaseClient;
const engines: SyncEngine[] = [];

function snapshotWithGoal(dailyGoal: number): Snapshot {
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyGoal = dailyGoal;
  return snapshot;
}

function remote(snapshot: Snapshot, revision = 1) {
  return {
    snapshot,
    revision,
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function memoryRepository(initial: Snapshot = emptySnapshot()) {
  let current = structuredClone(initial);
  let revision = 0;
  const listeners = new Set<(change: RepositoryChange) => void>();
  const read = vi.fn(async () => structuredClone(current));
  const migrateGuest = vi.fn(async (incoming: Snapshot) => {
    current = mergeSnapshots(current, incoming);
    return { durable: true, migrated: true };
  });
  const mergeSnapshot = vi.fn(async (incoming: Snapshot) => {
    current = mergeSnapshots(current, incoming);
    revision++;
    for (const listener of listeners) listener({ revision });
    return { durable: true };
  });
  const close = vi.fn(async () => {});
  const repo = {
    durable: true,
    read,
    migrateGuest,
    mergeSnapshot,
    close,
    subscribe(listener: (change: RepositoryChange) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  } as unknown as Repository;

  return {
    repo,
    read,
    migrateGuest,
    mergeSnapshot,
    close,
    write(update: Snapshot | ((snapshot: Snapshot) => Snapshot)) {
      const next =
        typeof update === "function"
          ? update(structuredClone(current))
          : update;
      current = structuredClone(next);
      revision++;
      for (const listener of listeners) listener({ revision });
    },
    clear() {
      current = emptySnapshot();
      revision++;
      for (const listener of listeners) listener({ revision, kind: "clear" });
    },
  };
}

type MemoryRepository = ReturnType<typeof memoryRepository>;

function createEngine(
  repository: MemoryRepository,
  userId = "user-1",
  options: {
    guest?: MemoryRepository;
    debounceMs?: number;
    retryBaseMs?: number;
    maxRetryMs?: number;
  } = {},
) {
  const guest = options.guest ?? memoryRepository();
  const openGuestRepository = vi.fn(async () => guest.repo);
  const onState = vi.fn();
  const engine = new SyncEngine({
    client,
    repo: repository.repo,
    userId,
    onState,
    openGuestRepository,
    debounceMs: options.debounceMs,
    retryBaseMs: options.retryBaseMs,
    maxRetryMs: options.maxRetryMs,
  });
  engines.push(engine);
  return { engine, guest, openGuestRepository, onState };
}

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
  pull.mockReset();
  push.mockReset();
  push.mockImplementation(
    async (_client, _snapshot, baseRevision) => (baseRevision ?? 0) + 1,
  );
});

afterEach(() => {
  for (const engine of engines.splice(0)) engine.dispose();
  vi.useRealTimers();
  vi.restoreAllMocks();
  localStorage.clear();
});

it("首次 pull 完成后才 migrateGuest，并在迁移后上传", async () => {
  const pendingPull = deferred<Awaited<ReturnType<typeof pullSnapshot>>>();
  pull.mockReturnValue(pendingPull.promise);
  const repository = memoryRepository();
  const guestSnapshot = snapshotWithGoal(25);
  const guest = memoryRepository(guestSnapshot);
  const { engine, openGuestRepository } = createEngine(repository, "user-1", {
    guest,
  });

  const syncing = engine.syncNow();
  expect(pull).toHaveBeenCalledOnce();
  expect(repository.migrateGuest).not.toHaveBeenCalled();

  pendingPull.resolve(null);
  await syncing;

  expect(openGuestRepository).toHaveBeenCalledOnce();
  expect(repository.migrateGuest).toHaveBeenCalledWith(guestSnapshot);
  expect(guest.close).toHaveBeenCalledOnce();
  expect(pull.mock.invocationCallOrder[0]).toBeLessThan(
    repository.migrateGuest.mock.invocationCallOrder[0],
  );
  expect(repository.migrateGuest.mock.invocationCallOrder[0]).toBeLessThan(
    push.mock.invocationCallOrder[0],
  );
  expect(push.mock.calls[0][1].preferences.dailyGoal).toBe(25);
});

it("本地写入在 debounce 到期后 push", async () => {
  vi.useFakeTimers();
  const initial = snapshotWithGoal(10);
  pull.mockResolvedValue(remote(initial, 4));
  const repository = memoryRepository(initial);
  const { engine } = createEngine(repository, "user-1", { debounceMs: 100 });
  await engine.syncNow();
  expect(push).not.toHaveBeenCalled();

  repository.write(snapshotWithGoal(20));
  expect(engine.getState().status).toBe("pending");
  await vi.advanceTimersByTimeAsync(99);
  expect(push).not.toHaveBeenCalled();

  await vi.advanceTimersByTimeAsync(1);
  expect(push).toHaveBeenCalledOnce();
  expect(push).toHaveBeenCalledWith(
    client,
    snapshotWithGoal(20),
    4,
    "user-1",
  );
  expect(engine.getState().status).toBe("synced");
});

it("上传期间再次写入会保留 dirty 并继续下一轮上传", async () => {
  pull.mockResolvedValue(null);
  const firstPush = deferred<number>();
  push.mockImplementationOnce(() => firstPush.promise);
  const repository = memoryRepository();
  const { engine } = createEngine(repository);

  const syncing = engine.syncNow();
  await vi.waitFor(() => expect(push).toHaveBeenCalledOnce());
  repository.write(snapshotWithGoal(30));
  firstPush.resolve(1);
  await syncing;

  expect(push).toHaveBeenCalledTimes(2);
  expect(push.mock.calls[0][1]).toEqual(emptySnapshot());
  expect(push.mock.calls[1][1]).toEqual(snapshotWithGoal(30));
  expect(engine.getState().status).toBe("synced");
});

it("RevisionConflictError 后 pull-merge，并基于新 revision 重试", async () => {
  const cloud = snapshotWithGoal(40);
  pull.mockResolvedValueOnce(null).mockResolvedValueOnce(remote(cloud, 7));
  push
    .mockRejectedValueOnce(new RevisionConflictError("云端版本已变化"))
    .mockResolvedValueOnce(8);
  const repository = memoryRepository();
  const { engine } = createEngine(repository);

  await expect(engine.syncNow()).resolves.toBeUndefined();

  expect(pull).toHaveBeenCalledTimes(2);
  expect(repository.mergeSnapshot).toHaveBeenCalledWith(cloud);
  expect(push).toHaveBeenCalledTimes(2);
  expect(push.mock.calls[1][1]).toEqual(cloud);
  expect(push.mock.calls[1][2]).toBe(7);
  expect(engine.getState()).toMatchObject({ status: "synced", error: null });
});

it("连续 RevisionConflictError 最多上传 3 次后报错", async () => {
  pull
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce(remote(snapshotWithGoal(20), 1))
    .mockResolvedValueOnce(remote(snapshotWithGoal(30), 2));
  push.mockRejectedValue(new RevisionConflictError("云端版本已变化"));
  const repository = memoryRepository();
  const { engine } = createEngine(repository);

  await expect(engine.syncNow()).rejects.toThrow(
    "云端版本连续变化，请稍后点“立即同步”重试。",
  );

  expect(push).toHaveBeenCalledTimes(3);
  expect(pull).toHaveBeenCalledTimes(3);
  expect(engine.getState().status).toBe("error");
});

it("IntegrityError 进入 conflict 且本地写入不会触发自动重试", async () => {
  vi.useFakeTimers();
  pull.mockResolvedValue(remote(snapshotWithGoal(20), 3));
  const repository = memoryRepository(snapshotWithGoal(10));
  repository.mergeSnapshot.mockRejectedValue(
    new IntegrityError("存在相同 ID 的不同内容"),
  );
  const { engine } = createEngine(repository, "user-1", { debounceMs: 100 });

  await expect(engine.syncNow()).rejects.toBeInstanceOf(IntegrityError);
  expect(engine.getState().status).toBe("conflict");
  expect(push).not.toHaveBeenCalled();

  repository.write(snapshotWithGoal(30));
  await vi.advanceTimersByTimeAsync(120_000);
  expect(pull).toHaveBeenCalledOnce();
  expect(push).not.toHaveBeenCalled();
  await expect(engine.syncNow()).rejects.toBeInstanceOf(SyncError);
  expect(pull).toHaveBeenCalledOnce();
});

it("网络错误按指数退避重试且延迟不超过 maxRetryMs", async () => {
  vi.useFakeTimers();
  pull.mockRejectedValue(new Error("Failed to fetch"));
  const repository = memoryRepository();
  const { engine } = createEngine(repository, "user-1", {
    retryBaseMs: 100,
    maxRetryMs: 250,
  });

  await expect(engine.syncNow()).rejects.toThrow("Failed to fetch");
  expect(engine.getState().status).toBe("offline");
  expect(pull).toHaveBeenCalledOnce();

  await vi.advanceTimersByTimeAsync(99);
  expect(pull).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(pull).toHaveBeenCalledTimes(2);

  await vi.advanceTimersByTimeAsync(199);
  expect(pull).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  expect(pull).toHaveBeenCalledTimes(3);

  await vi.advanceTimersByTimeAsync(249);
  expect(pull).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(1);
  expect(pull).toHaveBeenCalledTimes(4);
});

it("清空本机不上传空快照，下次同步拉取并恢复云端备份", async () => {
  const cloud = snapshotWithGoal(40);
  pull.mockResolvedValue(remote(cloud, 4));
  const repository = memoryRepository(cloud);
  const { engine } = createEngine(repository);
  await engine.syncNow();
  expect(push).not.toHaveBeenCalled();

  repository.clear();
  expect(engine.getState().status).toBe("cleared");
  await engine.syncNow();

  expect(pull).toHaveBeenCalledTimes(2);
  expect(push).not.toHaveBeenCalled();
  expect(await repository.repo.read()).toEqual(cloud);
  expect(engine.getState().status).toBe("synced");
});

it("拉取到不兼容版本时不合并本机数据，也不上传", async () => {
  pull.mockRejectedValue(
    new SyncError("云端记录来自更新的版本，请刷新页面完成更新后再同步。"),
  );
  const local = snapshotWithGoal(10);
  const repository = memoryRepository(local);
  const { engine } = createEngine(repository);

  await expect(engine.syncNow()).rejects.toThrow(
    "云端记录来自更新的版本，请刷新页面完成更新后再同步。",
  );

  expect(repository.mergeSnapshot).not.toHaveBeenCalled();
  expect(push).not.toHaveBeenCalled();
  expect(await repository.repo.read()).toEqual(local);
  expect(engine.getState()).toMatchObject({ status: "error" });
});

it("lastSyncAt 按 userId 读取和写入", async () => {
  const initial = emptySnapshot();
  pull.mockResolvedValue(remote(initial, 4));
  const oldA = "2025-01-01T00:00:00.000Z";
  const oldB = "2025-02-01T00:00:00.000Z";
  localStorage.setItem(lastSyncKey("user-a"), oldA);
  localStorage.setItem(lastSyncKey("user-b"), oldB);
  const repository = memoryRepository(initial);
  const a = createEngine(repository, "user-a");
  const b = createEngine(repository, "user-b");

  expect(a.engine.getState().lastSyncAt).toBe(oldA);
  expect(b.engine.getState().lastSyncAt).toBe(oldB);
  await b.engine.syncNow();

  const syncedAt = b.engine.getState().lastSyncAt;
  expect(syncedAt).not.toBe(oldB);
  expect(localStorage.getItem(lastSyncKey("user-b"))).toBe(syncedAt);
  expect(localStorage.getItem(lastSyncKey("user-a"))).toBe(oldA);
  expect(a.engine.getState().lastSyncAt).toBe(oldA);
});
