import type { SupabaseClient } from "@supabase/supabase-js";
import {
  guestDatabaseName,
  openRepository,
  type Repository,
} from "../../storage/repository";
import { IntegrityError, equal, type Snapshot } from "../../storage/types";
import {
  pullSnapshot,
  pushSnapshot,
  RevisionConflictError,
  SyncError,
} from "../../storage/supabase";

export type SyncStatus =
  | "idle"
  | "initializing"
  | "pending"
  | "syncing"
  | "synced"
  | "offline"
  | "error"
  | "conflict"
  | "cleared";

export interface SyncState {
  status: SyncStatus;
  lastSyncAt: string | null;
  error: string | null;
}

interface SyncEngineOptions {
  client: SupabaseClient;
  repo: Repository;
  userId: string;
  onState: (state: SyncState) => void;
  openGuestRepository?: () => Promise<Repository>;
  debounceMs?: number;
  retryBaseMs?: number;
  maxRetryMs?: number;
}

export function lastSyncKey(userId: string) {
  return "wordtide-last-sync:" + userId;
}

function readLastSync(userId: string): string | null {
  try {
    return localStorage.getItem(lastSyncKey(userId));
  } catch {
    return null;
  }
}

function networkFailure(error: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  return (
    error instanceof Error &&
    /failed to fetch|fetch failed|network|timeout|load failed|networkrequestfailed/i.test(
      error.message,
    )
  );
}

export class SyncEngine {
  private state: SyncState;
  private dirty = false;
  private initialized = false;
  private pullBeforeSync = false;
  private mergingRemote = false;
  private baseRevision: number | null = null;
  private running: Promise<void> | undefined;
  private debounceTimer: ReturnType<typeof setTimeout> | undefined;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private retryAttempt = 0;
  private disposed = false;
  private halted = false;
  private readonly unsubscribe: () => void;
  private readonly online = () => {
    this.retryAttempt = 0;
    this.pullBeforeSync = true;
    void this.request().catch(() => {});
  };
  private readonly visibility = () => {
    if (document.visibilityState === "visible") this.online();
  };

  constructor(private readonly options: SyncEngineOptions) {
    this.state = {
      status: "idle",
      lastSyncAt: readLastSync(options.userId),
      error: null,
    };
    this.unsubscribe = options.repo.subscribe((change) => {
      if (change.kind === "clear") this.handleLocalClear();
      else this.markDirty();
    });
    addEventListener("online", this.online);
    document.addEventListener("visibilitychange", this.visibility);
  }

  getState() {
    return { ...this.state };
  }

  start() {
    void this.request().catch(() => {});
  }

  async syncNow() {
    this.retryAttempt = 0;
    this.pullBeforeSync = true;
    await this.request();
  }

  private emit(patch: Partial<SyncState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.options.onState(this.getState());
  }

  private handleLocalClear() {
    if (this.disposed || this.halted) return;
    this.dirty = false;
    this.pullBeforeSync = true;
    this.emit({ status: "cleared", error: null });
  }

  private markDirty() {
    if (this.disposed || this.halted || this.mergingRemote) return;
    this.dirty = true;
    this.emit({
      status: navigator.onLine ? "pending" : "offline",
      error: null,
    });
    if (!this.running) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = setTimeout(() => {
        void this.request().catch(() => {});
      }, this.options.debounceMs ?? 3000);
    }
  }

  private request(): Promise<void> {
    if (this.disposed)
      return Promise.reject(new SyncError("同步已停止。"));
    if (this.halted)
      return Promise.reject(new SyncError(this.state.error ?? "请先处理数据冲突。"));
    if (this.running) return this.running;
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    let failed = false;
    let task: Promise<void>;
    task = this.flush()
      .catch((error) => {
        failed = true;
        this.handleFailure(error);
        throw error;
      })
      .finally(() => {
        if (this.running === task) this.running = undefined;
        if (!failed && !this.disposed && !this.halted && (this.dirty || this.pullBeforeSync))
          this.markDirty();
      });
    this.running = task;
    return task;
  }

  private async flush() {
    while (!this.disposed && !this.halted) {
      if (!this.initialized) {
        this.emit({ status: "initializing", error: null });
        await this.pullLatest();
        if (this.disposed) return;
        const guest = await (this.options.openGuestRepository ??
          (() => openRepository(guestDatabaseName())))();
        if (this.disposed) {
          await guest.close();
          return;
        }
        try {
          await this.options.repo.migrateGuest(await guest.read());
        } finally {
          await guest.close();
        }
        this.initialized = true;
      } else if (this.pullBeforeSync) {
        this.emit({ status: "syncing", error: null });
        await this.pullLatest();
      }
      if (this.disposed) return;
      if (!this.dirty) {
        if (this.pullBeforeSync) continue;
        this.retryAttempt = 0;
        this.emit({ status: "synced", error: null });
        return;
      }
      this.dirty = false;
      this.emit({ status: "syncing", error: null });
      await this.pushWithRetry();
      this.retryAttempt = 0;
    }
  }

  private async pullLatest() {
    const remote = await pullSnapshot(this.options.client, this.options.userId);
    if (this.disposed) return;
    this.baseRevision = remote?.revision ?? null;
    if (remote) await this.mergeRemote(remote.snapshot);
    else this.dirty = true;
    this.pullBeforeSync = false;
    this.recordSyncTime();
  }

  private async mergeRemote(incoming: Snapshot) {
    const before = await this.options.repo.read();
    if (!equal(before, incoming)) {
      this.mergingRemote = true;
      try {
        await this.options.repo.mergeSnapshot(incoming);
      } finally {
        this.mergingRemote = false;
      }
      const merged = await this.options.repo.read();
      if (!equal(merged, incoming)) this.dirty = true;
    }
  }

  private async pushWithRetry() {
    for (let conflict = 0; ; conflict++) {
      const snapshot = await this.options.repo.read();
      try {
        this.baseRevision = await pushSnapshot(
          this.options.client,
          snapshot,
          this.baseRevision,
          this.options.userId,
        );
        const latest = await this.options.repo.read();
        this.dirty = !equal(latest, snapshot);
        this.recordSyncTime();
        return;
      } catch (error) {
        if (!(error instanceof RevisionConflictError)) throw error;
        if (conflict >= 2)
          throw new SyncError("云端版本连续变化，请稍后点“立即同步”重试。");
        await this.pullLatest();
      }
    }
  }

  private recordSyncTime() {
    const now = new Date().toISOString();
    try {
      localStorage.setItem(lastSyncKey(this.options.userId), now);
    } catch {
      /* 无 localStorage 时仅保留内存状态 */
    }
    this.emit({ lastSyncAt: now });
  }

  private handleFailure(error: unknown) {
    if (this.disposed) return;
    this.dirty = true;
    if (error instanceof IntegrityError) {
      this.halted = true;
      this.emit({
        status: "conflict",
        error: "发现相同 ID 的不同内容，已停止自动同步。请先下载本机学习备份，再核对数据。",
      });
      return;
    }
    const message = error instanceof Error ? error.message : "同步失败，请稍后重试。";
    if (networkFailure(error)) {
      this.emit({
        status: "offline",
        error: navigator.onLine ? "网络暂时不可用，将自动重试。" : null,
      });
      const base = this.options.retryBaseMs ?? 2000;
      const max = this.options.maxRetryMs ?? 60000;
      const delay = Math.min(max, base * 2 ** this.retryAttempt++);
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        this.pullBeforeSync = true;
        void this.request().catch(() => {});
      }, delay);
    } else this.emit({ status: "error", error: message });
  }

  dispose() {
    this.disposed = true;
    clearTimeout(this.debounceTimer);
    clearTimeout(this.retryTimer);
    this.unsubscribe();
    removeEventListener("online", this.online);
    document.removeEventListener("visibilitychange", this.visibility);
  }
}
