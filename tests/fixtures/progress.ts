import type { Attempt, Session } from "../../src/learning/types";
export const attempt: Attempt = {
  id: "s:0",
  sessionId: "s",
  entryId: "custom:daily:apple",
  lexiconId: "custom:daily",
  contentVersion: "1",
  answeredAt: "2026-10-22T12:00:00.000Z",
  localDate: "2026-10-22",
  outcome: "incorrect",
  answer: "appel",
};
export const feedback: Session = {
  id: "s",
  lexiconId: "custom:daily",
  contentVersion: "1",
  queue: ["custom:daily:apple"],
  index: 0,
  answers: [attempt],
  assisted: false,
  phase: "feedback",
};
