import { expect, it } from "vitest";
import { openRepository } from "../../src/storage/repository";
import { parseLexicon } from "../../src/content/schema";
import {
  parseBackup,
  serializeBackup,
  validateSnapshot,
} from "../../src/storage/backup";
import { emptySnapshot } from "../../src/storage/types";
import {
  createCoachSession,
  reduceCoachSession,
} from "../../src/learning/coach";
import { fixture } from "../fixtures/lexicon";
import { mergeCoachSessions } from "../../src/storage/coach-schema";
import { openDB } from "idb";

const lexicon = parseLexicon(fixture);
it("cleans obsolete slow-play fields from disk without losing coach progress", async () => {
  const name = crypto.randomUUID();
  const repo = await openRepository(name);
  let session = createCoachSession(lexicon, [lexicon.entries[0]]);
  for (const event of [
    { type: "played" },
    { type: "next" },
    { type: "answer", value: "ple" },
    { type: "answer", value: "apple" },
    { type: "played" },
    { type: "answer", value: "appel" },
  ] as const)
    session = reduceCoachSession(session, event, lexicon);
  await repo.saveCoachSession(session, lexicon);
  const db = await openDB(name, 4);
  const legacy = {
    ...session,
    slowPlays: 3,
    answers: session.answers.map((answer) => ({ ...answer, slowPlays: 2 })),
  };
  await db.put("coach", legacy, session.id);
  db.close();
  const reopened = await openRepository(name);
  expect((await reopened.read()).coachSessions[0]).toEqual(session);
  const disk = await openDB(name, 4);
  expect(await disk.get("coach", session.id)).toEqual(session);
  disk.close();
  const snapshot = await reopened.read();
  expect(
    validateSnapshot({ ...snapshot, coachSessions: [legacy] }).coachSessions[0],
  ).toEqual(session);
});
it("saves coach drafts separately and restores them through backup/reopen", async () => {
  const name = crypto.randomUUID();
  const repo = await openRepository(name);
  const old = await repo.read();
  let session = createCoachSession(lexicon, lexicon.entries);
  session = reduceCoachSession(
    session,
    { type: "draft", value: "draft" },
    lexicon,
  );
  await repo.saveCoachSession(session, lexicon);
  const data = await repo.read();
  expect(data.coachSessions[0].draft).toBe("draft");
  expect(data.attempts).toEqual(old.attempts);
  expect(data.sessions).toEqual(old.sessions);
  expect(data.preferences).toEqual(old.preferences);
  expect(data.rewards).toEqual(old.rewards);
  expect((await (await openRepository(name)).read()).coachSessions).toEqual(
    data.coachSessions,
  );
  const restored = await openRepository(crypto.randomUUID());
  await restored.mergeBackup(parseBackup(serializeBackup(data)));
  expect((await restored.read()).coachSessions).toEqual(data.coachSessions);
});
it("upgrades an existing v3 database without replacing its vocabulary", async () => {
  const name = crypto.randomUUID();
  const old = await openDB(name, 3, {
    upgrade(db) {
      for (const store of [
        "attempts",
        "sessions",
        "lexicons",
        "settings",
        "plans",
        "history",
        "rewards",
      ])
        db.createObjectStore(store);
    },
  });
  await old.put("lexicons", lexicon, lexicon.id);
  old.close();
  const repo = await openRepository(name);
  expect(repo.durable).toBe(true);
  expect((await repo.read()).customLexicons).toEqual([lexicon]);
  expect((await repo.read()).coachSessions).toEqual([]);
});
it("a backup branch with more draft edits cannot overwrite further learning progress", () => {
  const initial = createCoachSession(lexicon, lexicon.entries.slice(0, 1));
  let advanced = reduceCoachSession(initial, { type: "played" }, lexicon);
  advanced = reduceCoachSession(advanced, { type: "next" }, lexicon);
  advanced = reduceCoachSession(
    advanced,
    { type: "answer", value: "ple" },
    lexicon,
  );
  advanced = reduceCoachSession(
    advanced,
    { type: "answer", value: "apple" },
    lexicon,
  );
  let drafts = initial;
  for (let i = 0; i < 10; i++)
    drafts = reduceCoachSession(
      drafts,
      { type: "draft", value: String(i) },
      lexicon,
    );
  expect(mergeCoachSessions([advanced], [drafts])[0].phase).toBe("dictation");
  expect(mergeCoachSessions([drafts], [advanced])[0].phase).toBe("dictation");
});
it("old snapshots default to empty coach records", () => {
  const { coachSessions: _, ...old } = emptySnapshot();
  expect(validateSnapshot(old).coachSessions).toEqual([]);
});
it("rejects stale page writes and keeps progress when merging old backups", async () => {
  const repo = await openRepository(crypto.randomUUID());
  const initial = createCoachSession(lexicon, lexicon.entries);
  await repo.saveCoachSession(initial, lexicon);
  const backup = parseBackup(serializeBackup(await repo.read()));
  const next = reduceCoachSession(initial, { type: "played" }, lexicon);
  await repo.saveCoachSession(next);
  await expect(
    repo.saveCoachSession({ ...initial, draft: "stale" }),
  ).rejects.toThrow();
  await repo.mergeBackup(backup);
  expect((await repo.read()).coachSessions[0]).toEqual(next);
});

it("整单元听写超过五词仍可保存、继续和备份恢复", async () => {
  const large = parseLexicon({
    ...fixture,
    entries: Array.from({ length: 12 }, (_, i) => ({
      ...fixture.entries[0],
      id: `custom:daily:word${i}`,
    })),
  });
  let session = createCoachSession(large, large.entries);
  expect(session.queue).toHaveLength(12);
  expect(new Set(session.testQueue).size).toBe(12);
  for (let i = 0; i < 12; i++) {
    for (const event of [
      { type: "played" },
      { type: "next" },
      { type: "answer", value: "ple" },
      { type: "answer", value: "apple" },
    ] as const)
      session = reduceCoachSession(session, event, large);
  }
  expect(session.phase).toBe("dictation");
  for (let i = 0; i < 12; i++) {
    for (const event of [
      { type: "played" },
      { type: "answer", value: "apple" },
      { type: "hide" },
      { type: "retry", value: "apple" },
      { type: "next" },
    ] as const)
      session = reduceCoachSession(session, event, large);
  }
  expect(session.phase).toBe("finished");
  expect(session.answers).toHaveLength(12);
  const name = crypto.randomUUID();
  const repo = await openRepository(name);
  await repo.saveCoachSession(session, large);
  expect((await (await openRepository(name)).read()).coachSessions[0]).toEqual(
    session,
  );
  expect(
    parseBackup(serializeBackup(await repo.read())).data.coachSessions[0],
  ).toEqual(session);
});
