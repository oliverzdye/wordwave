import { useState } from "react";
import { Check, ArrowRight, RotateCcw } from "lucide-react";
import { useWords, act } from "../../app/AppProvider";
import type { Session } from "../../learning/types";
import {
  planSessions,
  remedialGroups,
  sessionVisible,
} from "../../learning/plans";
import {
  computeBadges,
  computeSessionXp,
} from "../../learning/rewards";
import { Celebration } from "../rewards/Celebration";
import { resetPracticeScroll } from "./resetPracticeScroll";
export function ResultPage({ session }: { session: Session }) {
  const { lexicons, snapshot, start, go, nextRound } = useWords();
  const plan = snapshot.plans.find(
    (p) => p.id === snapshot.preferences.activePlanId,
  );
  const independent = session.answers.filter(
    (a) => a.outcome === "independent",
  ).length;
  const helped = session.answers.filter(
    (a) =>
      a.outcome !== "independent" &&
      ((a.correctness === "correct" &&
        a.help !== "none" &&
        a.targetMatched !== false) ||
        session.reinforced?.includes(a.entryId)),
  ).length;
  const sessionXp = computeSessionXp(session);
  const attemptIds = new Set(session.answers.map((a) => a.id));
  const prevSnapshot = {
    ...snapshot,
    attempts: snapshot.attempts.filter((a) => !attemptIds.has(a.id)),
    sessions: snapshot.sessions.filter((s) => s.id !== session.id),
  };
  const previousBadges = new Set(
    computeBadges(prevSnapshot).filter((badge) => badge.unlocked).map((badge) => badge.id),
  );
  const newlyUnlocked = computeBadges(snapshot)
    .filter(
      (b) => b.unlocked && !previousBadges.has(b.id),
    )
    .map((b) => b.name);
  const [showBadge, setShowBadge] = useState(true);
  const remaining = plan
    ? planSessions(snapshot, plan).some(
        (s) => s.phase !== "finished" && sessionVisible(snapshot, s),
      )
    : snapshot.preferences.pendingRoundIds.length > 0;
  const parent = plan?.parentPlanId
    ? snapshot.plans.find((p) => p.id === plan.parentPlanId)
    : undefined;
  const parentRemaining =
    parent &&
    planSessions(snapshot, parent).some(
      (s) => s.phase !== "finished" && sessionVisible(snapshot, s),
    );
  const groups = plan
    ? remedialGroups(snapshot, lexicons, plan, remaining ? session : undefined)
    : [];
  const priorIds = new Set(
    snapshot.plans
      .filter((p) => p.parentPlanId === plan?.id)
      .flatMap((p) => planSessions(snapshot, p).flatMap((s) => s.queue)),
  );
  const freshGroups = groups
    .map((g) => ({
      ...g,
      entries: g.entries.filter((e) => !priorIds.has(e.id)),
    }))
    .filter((g) => g.entries.length);
  const count = freshGroups.reduce((n, g) => n + g.entries.length, 0);
  function reinforce() {
    if (plan)
      act(
        start(freshGroups, {
          kind: "remedial",
          title: "回忆刚才的单词",
          parentPlanId: plan.id,
          automatic: true,
        }),
      );
  }
  return (
    <section className="result-card" ref={resetPracticeScroll}>
      <span className="result-seal">
        <Check size={40} />
      </span>
      <p className="eyebrow">每一次回忆，都会更熟一点</p>
      <h1>这一轮，认真完成啦。</h1>
      <p className="muted">
        {plan?.kind === "remedial"
          ? "这次收起答案，又认真想了一遍。"
          : "看看哪些能自己拼对，哪些还要巩固。"}
      </p>
      <div className="result-stats">
        <div>
          <strong>{independent}</strong>
          <span>自己拼对</span>
        </div>
        <div>
          <strong>{helped}</strong>
          <span>提示后或再次拼对</span>
        </div>
        <div>
          <strong>{session.answers.length - independent - helped}</strong>
          <span>还需巩固</span>
        </div>
        <div className="stat-xp">
          <strong>+{sessionXp}</strong>
          <span>本轮 XP</span>
        </div>
      </div>
      {count > 0 && <p>{count} 个词可以再回忆一遍，明天也会安排复习。</p>}
      {remaining && <p>这个计划还有内容，进度已经保存。</p>}
      <div className="result-actions">
        <button
          className={
            !remaining && !parentRemaining && !count ? "primary" : "text-button"
          }
          onClick={() => go("today")}
        >
          今天先到这里
        </button>
        {(remaining || parentRemaining) && (
          <button
            className={count > 0 ? "secondary" : "primary"}
            onClick={() => act(nextRound())}
          >
            {remaining ? "继续下一轮" : "回到原来的练习"}
            <ArrowRight size={18} />
          </button>
        )}
        {count > 0 && (
          <button className="primary" onClick={reinforce}>
            <RotateCcw size={16} />
            再练这些词
          </button>
        )}
      </div>
      {newlyUnlocked.length > 0 && (
        <Celebration
          open={showBadge}
          title="解锁了新徽章"
          subtitle={newlyUnlocked.join("、")}
          onClose={() => setShowBadge(false)}
        />
      )}
    </section>
  );
}
