import { useRef, useState } from "react";
import { ArrowLeft, ArrowRight, BookOpen, ChevronDown } from "lucide-react";
import { useWords, act } from "../../app/AppProvider";
import { visibleLexicons, currentAttempts } from "../../learning/plans";
import { useStudyDate } from "../../learning/useStudyDate";
import { isDue, projectReview, reviewIntervals } from "../../learning/review";
import { routes } from "../../app/routes";

const filters = [
  ["due", "到期复习"],
  ["mistakes", "错词本"],
  ["all", "全部记录"],
] as const;
const scopes = [
  ["current", "当前词库"],
  ["all", "全部词库"],
] as const;

const dateLabel = new Intl.DateTimeFormat("zh-CN", { month: "long", day: "numeric" });

export function ReviewPage() {
  const { snapshot, lexicons, currentLexicon, start, preferences } = useWords();
  const [filter, setFilter] = useState<(typeof filters)[number][0]>("due");
  const [unit, setUnit] = useState("all");
  const unitMenu = useRef<HTMLDetailsElement>(null);
  const today = useStudyDate();
  const visible = visibleLexicons(snapshot, lexicons);
  const scope = currentLexicon ? snapshot.preferences.reviewScope : "all";
  const attempts = currentAttempts(snapshot, visible);
  const states = projectReview(attempts);
  const mistakes = new Set(
    attempts
      .filter((attempt) => attempt.outcome !== "independent")
      .map((attempt) => attempt.entryId),
  );
  const records = visible.flatMap((lexicon) =>
    lexicon.entries.flatMap((entry) => {
      const state = states[entry.id];
      return state
        ? [{ lexicon, entry, state, unitKey: lexicon.id + "|" + entry.unitId }]
        : [];
    }),
  );
  const scoped =
    scope === "current"
      ? records.filter(({ lexicon }) => lexicon.id === currentLexicon?.id)
      : records;
  const recordedUnits = new Set(scoped.map(({ unitKey }) => unitKey));
  const units = visible.flatMap((lexicon) =>
    lexicon.units.flatMap((item) => {
      const id = lexicon.id + "|" + item.id;
      return recordedUnits.has(id)
        ? [
            {
              id,
              label:
                scope === "all"
                  ? lexicon.title + " · " + item.title
                  : item.title,
            },
          ]
        : [];
    }),
  );
  const showUnits = units.length > 1;
  const chosenUnit = showUnits
    ? units.find((option) => option.id === unit)
    : undefined;
  function matchesFilter(row: (typeof records)[number]) {
    if (filter === "due") return isDue(row.state, today);
    if (filter === "mistakes")
      return !row.state.mastered && mistakes.has(row.entry.id);
    return true;
  }
  const matchesScope = scoped.filter(matchesFilter);
  const rows = matchesScope
    .filter((row) => !chosenUnit || chosenUnit.id === row.unitKey)
    .sort((a, b) =>
      (a.state.dueDate ?? "9999").localeCompare(b.state.dueDate ?? "9999"),
    );
  let nextDate: string | undefined;
  if (filter === "due" && !rows.length) {
    for (const { state, unitKey } of scoped) {
      if (chosenUnit && chosenUnit.id !== unitKey) continue;
      const due = state.dueDate;
      if (due && due > today && (!nextDate || due < nextDate)) nextDate = due;
    }
  }
  const otherMatches =
    scope === "current" &&
    records.some(
      (row) => row.lexicon.id !== currentLexicon?.id && matchesFilter(row),
    );

  function closeUnitMenu() {
    if (unitMenu.current) unitMenu.current.open = false;
  }

  function review() {
    act(
      start(
        visible
          .map((lexicon) => ({
            lexicon,
            entries: rows
              .filter((row) => row.lexicon.id === lexicon.id)
              .map((row) => row.entry),
          }))
          .filter((group) => group.entries.length),
        { kind: "review", title: "复习单词" },
      ),
    );
  }

  const emptyTitle =
    filter === "due"
      ? "暂无到期词"
      : filter === "mistakes"
        ? "暂无待巩固的错词"
        : "暂无练习记录";
  const emptyDetail =
    chosenUnit && matchesScope.length
      ? "这个单元没有匹配的词，可以清除单元筛选。"
      : otherMatches
        ? "其他词库有匹配的词，切换到「全部词库」可查看。"
        : filter === "due"
          ? "有到期的词时，会出现在这里。"
          : filter === "mistakes"
            ? "需要巩固的错词会出现在这里。"
            : "练习过的单词会出现在这里。";

  return (
    <div className="review-page">
      <a
        className="review-back"
        href={`#${routes.today}`}
      >
        <ArrowLeft size={15} aria-hidden="true" />{" "}
        返回练习
      </a>
      <h1>我的复习本</h1>
      <div
        className="review-segments review-filters"
        role="group"
        aria-label="复习类型"
      >
        {filters.map(([id, label]) => (
          <button
            type="button"
            key={id}
            aria-pressed={filter === id}
            onClick={() => {
              setFilter(id);
              closeUnitMenu();
            }}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="review-selectors">
        {currentLexicon && (
          <div
            className="review-segments review-scopes"
            role="group"
            aria-label="复习范围"
          >
            {scopes.map(([id, label]) => (
              <button
                type="button"
                key={id}
                aria-pressed={scope === id}
                onClick={() => {
                  if (scope === id) return;
                  setUnit("all");
                  closeUnitMenu();
                  act(preferences({ reviewScope: id }));
                }}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {showUnits && (
          <details
            className="review-units"
            ref={unitMenu}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget))
                closeUnitMenu();
            }}
            onKeyDown={(event) => {
              if (event.key !== "Escape" || !unitMenu.current?.open) return;
              closeUnitMenu();
              unitMenu.current.querySelector("summary")?.focus();
            }}
          >
            <summary
              aria-label={`筛选单元，${chosenUnit?.label ?? "所有单元"}`}
            >
              <span>{chosenUnit?.label ?? "所有单元"}</span>
              <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div
              className="review-unit-options"
              role="group"
              aria-label="选择复习单元"
            >
              {[{ id: "all", label: "所有单元" }, ...units].map(
                ({ id, label }) => (
                  <button
                    type="button"
                    key={id}
                    aria-pressed={(chosenUnit?.id ?? "all") === id}
                    onClick={() => {
                      setUnit(id);
                      closeUnitMenu();
                      unitMenu.current?.querySelector("summary")?.focus();
                    }}
                  >
                    {label}
                  </button>
                ),
              )}
            </div>
          </details>
        )}
      </div>
      <section className="review-task" aria-label="复习任务">
        {rows.length ? (
          <div className="review-result">
            <div>
              <h2>{rows.length} 个词可复习</h2>
              <p>{filter === "due" ? "这些词已到复习时间，先试着自己拼写。" : "看中文提示，拼写英文。"}</p>
            </div>
            <button className="primary" onClick={review}>
              开始复习 <ArrowRight size={15} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="review-empty" aria-live="polite">
            <BookOpen size={18} aria-hidden="true" />
            <div>
              <h2>{emptyTitle}</h2>
              {nextDate ? (
                <p>下次复习在 <time dateTime={nextDate}>{dateLabel.format(new Date(nextDate + "T12:00:00"))}</time>。</p>
              ) : <p>{emptyDetail}</p>}
              {nextDate && otherMatches && <p>{emptyDetail}</p>}
            </div>
          </div>
        )}
        {filter === "due" && (
          <details className="review-schedule">
            <summary>
              为什么这样复习？ <ChevronDown size={15} aria-hidden="true" />
            </summary>
            <div>
              <p>刚学会的词通常忘得快，所以先短间隔复习。隔一段时间再试着自己拼，可以帮你记得更久。</p>
              <p>独立拼对后，按 <strong>{reviewIntervals.join("、")} 天</strong>逐步拉长两次复习的间隔。拼错或用了提示，下次复习就安排在 {reviewIntervals[0]} 天后。</p>
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
