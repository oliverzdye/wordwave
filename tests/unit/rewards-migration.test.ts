import { it, expect } from "vitest";
import { openDB } from "idb";
import { openRepository } from "../../src/storage/repository";
import { emptySnapshot } from "../../src/storage/types";
import { parseLexicon } from "../../src/content/schema";
import { fixture } from "../fixtures/lexicon";
import { attempt, feedback } from "../fixtures/progress";

it.each([
  { version: 1, hasRewards: false },
  { version: 2, hasRewards: false },
  { version: 2, hasRewards: true },
])(
  "旧数据库 v$version（激励表：$hasRewards）升级后保留学习记录并持久化激励",
  async ({ version, hasRewards }) => {
    const name = crypto.randomUUID();
    const legacyStores = ["attempts", "sessions", "lexicons", "settings"];
    if (version === 2) legacyStores.push("plans", "history");
    if (hasRewards) legacyStores.push("rewards");
    const db = await openDB(name, version, {
      upgrade(database) {
        for (const store of legacyStores) database.createObjectStore(store);
      },
    });
    const lexicon = parseLexicon(fixture);
    const preferences = {
      ...emptySnapshot().preferences,
      dailyGoal: 15 as const,
      activeSessionId: feedback.id,
      selectedBookId: lexicon.id,
    };
    const plan = {
      id: "existing-plan",
      title: "原来的练习",
      kind: "course" as const,
      createdDate: "2026-10-22",
      roundIds: [feedback.id],
    };
    const tx = db.transaction(legacyStores, "readwrite");
    await tx.objectStore("attempts").put(attempt, attempt.id);
    await tx.objectStore("sessions").put(feedback, feedback.id);
    await tx.objectStore("lexicons").put(lexicon, lexicon.id);
    await tx.objectStore("settings").put(preferences, "preferences");
    if (version === 2) {
      await tx.objectStore("plans").put(plan, plan.id);
      await tx
        .objectStore("history")
        .put(lexicon, lexicon.id + "@" + lexicon.contentVersion);
    }
    if (hasRewards) {
      await tx
        .objectStore("rewards")
        .put({ goalMetDates: ["2026-10-25"] }, "state");
    }
    await tx.done;
    db.close();

    const repo = await openRepository(name);
    expect(repo.durable).toBe(true);
    const saved = await repo.read();
    expect(saved.attempts).toEqual([attempt]);
    expect(saved.sessions).toEqual([feedback]);
    expect(saved.customLexicons).toEqual([lexicon]);
    expect(saved.preferences).toEqual(preferences);
    expect(saved.plans).toEqual(version === 2 ? [plan] : []);
    expect(saved.lexiconHistory).toEqual(version === 2 ? [lexicon] : []);
    expect(saved.rewards.goalMetDates).toEqual(
      hasRewards ? ["2026-10-25"] : [],
    );

    await repo.mergeSnapshot({
      ...saved,
      rewards: { goalMetDates: ["2026-10-26"] },
    });
    const reopened = await openRepository(name);
    expect(reopened.durable).toBe(true);
    const afterReload = await reopened.read();
    expect(afterReload.attempts).toEqual([attempt]);
    expect(afterReload.rewards.goalMetDates).toEqual(
      hasRewards ? ["2026-10-25", "2026-10-26"] : ["2026-10-26"],
    );
  },
);
