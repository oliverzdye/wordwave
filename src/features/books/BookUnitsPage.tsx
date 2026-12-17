import { useState } from "react";
import { ArrowLeft, ArrowRight, Shuffle } from "lucide-react";
import { useWords, act } from "../../app/AppProvider";
import { currentAttempts } from "../../learning/plans";
import { routes } from "../../app/routes";
import type { Entry, Lexicon } from "../../content/types";

const kinds: { id: Entry["kind"]; label: string }[] = [
  { id: "word", label: "单词" },
  { id: "phrase", label: "短语" },
  { id: "properNoun", label: "专有名词" },
  { id: "play", label: "戏剧扩展词" },
];

export function BookUnitsPage({
  lexicon,
  fromExplore = false,
}: {
  lexicon: Lexicon;
  fromExplore?: boolean;
}) {
  const {
    snapshot,
    preferences,
    start,
    startUnitPractice,
    currentLexicon,
    currentUnitId,
    selectBook,
  } = useWords();
  const [unit, setUnit] = useState(() =>
    currentLexicon?.id === lexicon.id &&
    lexicon.units.some((item) => item.id === currentUnitId)
      ? currentUnitId!
      : lexicon.units[0].id,
  );
  const entries = lexicon.entries.filter((entry) => entry.unitId === unit);
  const practiced = new Set(
    currentAttempts(snapshot, [lexicon]).map((attempt) => attempt.entryId),
  );
  const { includeKinds, shuffle } = snapshot.preferences;
  const selectedEntries = entries.filter((entry) =>
    includeKinds.includes(entry.kind),
  );
  const unseenCount = selectedEntries.filter(
    (entry) => !practiced.has(entry.id),
  ).length;
  const availableKinds = kinds.filter(({ id }) =>
    entries.some((entry) => entry.kind === id),
  );

  function openMode(run: () => void | Promise<void>) {
    act(selectBook(lexicon.id, unit).then(run));
  }

  return (
    <div className="unit-study-page">
      <a
        className="review-back"
        href={`#${fromExplore ? routes.explore : routes.today}`}
      >
        <ArrowLeft size={15} aria-hidden="true" />{" "}
        {fromExplore ? "返回探索" : "返回练习"}
      </a>
      <header className="unit-study-heading">
        <h1>{lexicon.title}</h1>
        <p>
          {lexicon.entries.length} 个词条 · {lexicon.units.length} 个单元
        </p>
      </header>

      <div className="unit-study-units" role="group" aria-label="选择单元">
        {lexicon.units.map((item) => {
          const words = lexicon.entries.filter(
            (entry) => entry.unitId === item.id,
          );
          return (
            <button
              type="button"
              aria-label={item.title}
              aria-pressed={unit === item.id}
              key={item.id}
              onClick={() => {
                setUnit(item.id);
                act(selectBook(lexicon.id, item.id));
              }}
            >
              <strong>{item.title}</strong>
              <small>
                {words.filter((entry) => practiced.has(entry.id)).length} /{" "}
                {words.length}
              </small>
            </button>
          );
        })}
      </div>

      <section
        className="unit-study-card"
        aria-labelledby="unit-spelling-title"
      >
        <h2 id="unit-spelling-title">拼写练习</h2>
        <div className="unit-study-options">
          <div role="group" aria-label="词类">
            {availableKinds.map(({ id, label }) => (
              <label key={id}>
                <input
                  type="checkbox"
                  checked={includeKinds.includes(id)}
                  onChange={(event) => {
                    act(
                      preferences({
                        includeKinds: event.target.checked
                          ? [...includeKinds, id]
                          : includeKinds.filter((kind) => kind !== id),
                      }),
                    );
                  }}
                />
                {label}
              </label>
            ))}
          </div>
          <label className="unit-study-shuffle">
            <input
              type="checkbox"
              checked={shuffle}
              onChange={(event) =>
                act(preferences({ shuffle: event.target.checked }))
              }
            />
            <Shuffle size={13} aria-hidden="true" /> 打乱顺序
          </label>
        </div>
        <p>
          {selectedEntries.length
            ? unseenCount > 0
              ? `优先练 ${unseenCount} 个未练词`
              : `可重练 ${selectedEntries.length} 个词`
            : "选一个本单元有词条的词类，就可以开始。"}
        </p>
        <div className="unit-study-actions">
          <button
            className="secondary"
            disabled={!selectedEntries.length}
            onClick={() => openMode(() => start([{ lexicon, entries }]))}
          >
            练整个单元
          </button>
          <button
            className="primary"
            disabled={!selectedEntries.length}
            onClick={() => openMode(startUnitPractice)}
          >
            开始练习 <ArrowRight size={15} aria-hidden="true" />
          </button>
        </div>
      </section>
    </div>
  );
}
