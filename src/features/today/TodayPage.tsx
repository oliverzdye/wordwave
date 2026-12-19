import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  History,
  Minus,
  Plus,
  RotateCcw,
} from "lucide-react";
import { useWords, act } from "../../app/AppProvider";
import { useStudyDate } from "../../learning/useStudyDate";
import { isPracticeAnswer } from "../../learning/review";
import {
  dailySelection,
  extraPracticeGroups,
  resumeTargetForBook,
} from "../../learning/plans";
import { bookRoute, routes } from "../../app/routes";

const goalPresets = [5, 10, 15, 20];

function DailyGoal() {
  const { snapshot, preferences } = useWords();
  const goal = snapshot.preferences.dailyGoal;
  const [draft, setDraft] = useState(String(goal));
  const goalInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // A previous keystroke may finish saving while a longer value is being typed.
    if (document.activeElement !== goalInput.current) setDraft(String(goal));
  }, [goal]);

  function setGoal(next: number) {
    if (next !== goal && next >= 1 && next <= 100) {
      act(preferences({ dailyGoal: next, selectionUpdatedAt: new Date().toISOString() }));
    }
  }

  function changeDraft(value: string) {
    const digits = value.replace(/[^\d]/g, "").slice(0, 3);
    setDraft(digits);
    const next = Number(digits);
    if (digits && next >= 1 && next <= 100) setGoal(next);
  }

  function commitDraft() {
    const next = Number(draft);
    if (!draft || !Number.isFinite(next)) {
      setDraft(String(goal));
      return;
    }
    const clamped = Math.min(100, Math.max(1, Math.round(next)));
    setGoal(clamped);
    setDraft(String(clamped));
  }

  return (
    <details className="practice-goal-options">
      <summary>
        <span>每日目标</span>
        <span>{goal} 个词 <ChevronDown size={15} aria-hidden="true" /></span>
      </summary>
      <div className="practice-goal-controls">
        <div className="goal-stepper" role="group" aria-label="调整每日练习量">
          <button type="button" aria-label="减少每日练习量" disabled={goal <= 1} onClick={() => setGoal(goal - 1)}>
            <Minus size={16} aria-hidden="true" />
          </button>
          <input
            ref={goalInput}
            className="goal-input"
            aria-label="自定义每日练习量"
            aria-describedby="daily-goal-range"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={3}
            value={draft}
            onChange={(event) => changeDraft(event.target.value)}
            onBlur={commitDraft}
            onKeyDown={(event) => {
              if (event.key === "Enter") event.currentTarget.blur();
            }}
          />
          <button type="button" aria-label="增加每日练习量" disabled={goal >= 100} onClick={() => setGoal(goal + 1)}>
            <Plus size={16} aria-hidden="true" />
          </button>
        </div>
        <small id="daily-goal-range">每天 1–100 个词</small>
        <div className="grade-tabs" role="group" aria-label="每日练习量">
          {goalPresets.map((preset) => (
            <button
              type="button"
              key={preset}
              aria-pressed={goal === preset}
              className={goal === preset ? "selected" : ""}
              onClick={() => setGoal(preset)}
            >
              {preset} 个
            </button>
          ))}
        </div>
      </div>
    </details>
  );
}

export function TodayPage() {
  const {
    snapshot,
    lexicons,
    go,
    openLibrary,
    resume,
    startDaily,
    startExtraPractice,
  } = useWords();
  const today = useStudyDate();
  const date = new Intl.DateTimeFormat("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date(today + "T12:00:00"));
  const task = dailySelection(snapshot, lexicons, today);
  const selected = task.selected;
  const unit = selected?.units.find(
    (item) => item.id === snapshot.preferences.selectedUnitId,
  );
  const active = resumeTargetForBook(
    snapshot,
    lexicons,
    snapshot.preferences.selectedBookId,
  );
  const canPracticeMore = extraPracticeGroups(snapshot, lexicons).length > 0;
  const dailyTitle =
    task.dueCount && task.newCount
      ? `先复习 ${task.dueCount} 个，再练 ${task.newCount} 个新词`
      : task.dueCount
        ? `今天复习 ${task.dueCount} 个词`
        : `今天练 ${task.newCount} 个新词`;

  let title = "本单元的新词已练完";
  let detail = "可以换个单元，或去复习本看看需要巩固的词。";
  let actionLabel = "更换单元";
  let action = openLibrary;
  if (active) {
    title = "继续上次的练习";
    const { index, queue } = active.session;
    const question = Math.min(index + 1, queue.length);
    const position = `本轮第 ${question} / ${queue.length} 题`;
    detail =
      active.plan && active.plan.kind !== "daily"
        ? `${active.plan.title} · ${position}`
        : position;
    actionLabel = "继续练习";
    action = () => act(resume());
  } else if (!selected) {
    title = "当前词库暂不可用";
    detail = "可以重新加载当前词库，或先换一个词库练习。";
    actionLabel = "查看词库";
  } else if (task.unavailableReviewCount > 0) {
    title = "待复习的词还没加载";
    detail = "重新加载当前词库后再继续。";
    actionLabel = "查看词库";
  } else if (task.dueCount || task.newCount) {
    title = dailyTitle;
    detail = "看中文提示，拼写英文单词。";
    actionLabel = "开始今天的练习";
    action = () => act(startDaily());
  } else {
    if (task.goalMet) {
      title = "今日目标已达成";
      detail = "今天可以先到这里。";
    }
    if (canPracticeMore) {
      if (!task.goalMet) detail = "可以用本单元的词再练一轮。";
      actionLabel = "再练一轮";
      action = () => act(startExtraPractice());
    }
  }

  return (
    <div className="practice-today">
      <div className="practice-today-heading">
        <h1>今天的练习</h1>
        <time dateTime={today}>{date}</time>
      </div>
      {!snapshot.preferences.selectedBookId ? (
        <section className="practice-today-task" aria-labelledby="first-run-title">
          <h2 id="first-run-title">选一个词库，开始练习</h2>
          <p>从一个单元开始，之后每天都可以接着练。</p>
          <button className="primary" onClick={openLibrary}>
            选择词库和单元 <ArrowRight size={17} aria-hidden="true" />
          </button>
        </section>
      ) : (
        <>
          <button
            className="practice-today-scope"
            aria-label="更换练习词库或单元"
            aria-describedby="current-practice-scope"
            onClick={openLibrary}
          >
            <BookOpen size={17} aria-hidden="true" />
            <span id="current-practice-scope">
              <strong>{selected?.title ?? "查看当前词库"}</strong>
              {unit && <small>{unit.title}</small>}
            </span>
            <ChevronDown size={17} aria-hidden="true" />
          </button>

          <section
            className="practice-today-task"
            aria-labelledby="practice-task-title"
          >
            <h2 id="practice-task-title">{title}</h2>
            <p>{detail}</p>
            <button className="primary" onClick={action}>
              {actionLabel} <ArrowRight size={17} aria-hidden="true" />
            </button>
          </section>
          <div className="practice-today-goal">
            <div>
              {task.goalMet && <Check size={15} aria-hidden="true" />}
              <span>
                今天已练{" "}
                <strong>
                  {task.doneCount} / {task.goal}
                </strong>{" "}
                个词
              </span>
            </div>
            <progress
              max={task.goal}
              value={Math.min(task.doneCount, task.goal)}
              aria-label="今天的练习进度"
            />
          </div>
        </>
      )}

      <DailyGoal />

      <section className="practice-today-tools" aria-label="练习工具与记录">
        {selected && (
          <button onClick={() => go(bookRoute(selected.id))}>
            <BookOpen size={18} aria-hidden="true" />
            <span>单元练习</span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
        <button onClick={() => go(routes.review)}>
          <RotateCcw size={18} aria-hidden="true" />
          <span>我的复习本</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
        <button onClick={() => go(routes.practiceHistory)}>
          <History size={18} aria-hidden="true" />
          <span>练习记录</span>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </section>
    </div>
  );
}

export function PracticeHistoryPage() {
  const { snapshot } = useWords();
  const [visibleDays, setVisibleDays] = useState(7);
  const attempts = snapshot.attempts.filter(isPracticeAnswer);
  const attemptCount = attempts.length;
  const practicedCount = new Set(attempts.map(({ entryId }) => entryId)).size;
  const reinforcedCount = snapshot.sessions.reduce(
    (count, session) => count + (session.reinforced?.length ?? 0), 0,
  );
  // Group by the study date captured at answer time, even after travel.
  const byDate = new Map<string, { attempts: number; independent: number }>();
  for (const attempt of attempts) {
    const day = byDate.get(attempt.localDate) ?? { attempts: 0, independent: 0 };
    day.attempts++;
    if (attempt.outcome === "independent") day.independent++;
    byDate.set(attempt.localDate, day);
  }
  const days = [...byDate.keys()].sort().reverse();

  return (
    <div className="practice-history">
      <a className="review-back" href={`#${routes.today}`}>
        <ArrowLeft size={15} aria-hidden="true" /> 返回练习
      </a>
      <header>
        <h1>练习记录</h1>
        <p className="muted">汇总全部词表的拼写练习。</p>
      </header>
      {attemptCount ? (
        <dl className="practice-history-stats">
          <div><dt>累计练习词数</dt><dd>{practicedCount} 个</dd></div>
          <div><dt>作答次数</dt><dd>{attemptCount} 次</dd></div>
          <div><dt>再次拼对</dt><dd>{reinforcedCount} 次</dd></div>
        </dl>
      ) : (
        <p className="practice-history-empty">完成第一道拼写题后，记录就会出现在这里。</p>
      )}
      {days.length > 0 && (
        <section className="practice-history-days" aria-labelledby="practice-days-title">
          <h2 id="practice-days-title">每日记录</h2>
          <table>
            <thead>
              <tr>
                <th scope="col">日期</th>
                <th scope="col">作答</th>
                <th scope="col">自己拼对</th>
              </tr>
            </thead>
            <tbody>
              {days.slice(0, visibleDays).map((date) => {
                const day = byDate.get(date)!;
                return (
                  <tr key={date}>
                    <th scope="row"><time dateTime={date}>{date}</time></th>
                    <td>{day.attempts} 次</td>
                    <td>{day.independent} 次</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {visibleDays < days.length && (
            <button className="text-button" onClick={() => setVisibleDays((count) => count + 7)}>
              查看更早记录 <ChevronDown size={16} aria-hidden="true" />
            </button>
          )}
        </section>
      )}
    </div>
  );
}
