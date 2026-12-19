import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Image,
} from "lucide-react";
import { useState } from "react";
import { useWords, act } from "../../app/AppProvider";
import { visibleLexicons } from "../../learning/plans";
import { routes } from "../../app/routes";
import { ambientScenes, readFeedAppearance } from "../feed/AmbientArt";
import { useKnownWords } from "../feed/useKnownWords";
import { AccountHome, AccountLogout } from "../parent/ParentAuthPanel";

function useWordGroups(ids: ReadonlySet<string>) {
  const { snapshot, lexicons } = useWords();
  return visibleLexicons(snapshot, lexicons)
    .map((lexicon) => ({
      lexicon,
      entries: lexicon.entries.filter((entry) => ids.has(entry.id)),
    }))
    .filter(({ entries }) => entries.length > 0);
}

export function ProgressPage() {
  const { favorites, learningUserId } = useWords();
  const known = useKnownWords(learningUserId);
  const knownCount = useWordGroups(known.ids).reduce(
    (count, { entries }) => count + entries.length,
    0,
  );
  const groups = useWordGroups(new Set(favorites));
  const favoriteCount = groups.reduce(
    (count, { entries }) => count + entries.length,
    0,
  );
  const appearance = readFeedAppearance();
  const appearanceLabel =
    appearance.mode === "illustration"
      ? "漫画"
      : ambientScenes.find(({ id }) => id === appearance.scene)?.label;

  return (
    <div className="profile-home">
      <header className="profile-head">
        <h1>我的</h1>
      </header>
      <AccountHome />

      <section className="profile-links" aria-label="我的单词">
        <a href={`#${routes.favorites}`}>
          <Bookmark size={18} aria-hidden="true" />
          <span>单词收藏</span>
          {favoriteCount > 0 && <small>{favoriteCount} 个词</small>}
          <ChevronRight size={16} aria-hidden="true" />
        </a>
        <a
          href={`#${routes.known}`}
          aria-label="我会的词"
          aria-describedby={knownCount > 0 ? "known-count" : undefined}
        >
          <Check size={18} aria-hidden="true" />
          <span>我会的词</span>
          {knownCount > 0 && <small id="known-count">{knownCount} 个词</small>}
          <ChevronRight size={16} aria-hidden="true" />
        </a>
      </section>

      <section className="profile-links" aria-label="外观">
        <a href={`#${routes.profileBackground}`}>
          <Image size={18} aria-hidden="true" />
          <span>刷词外观</span>
          <small>
            {appearance.theme === "day" ? "日间" : "夜间"} · {appearanceLabel}
          </small>
          <ChevronRight size={16} aria-hidden="true" />
        </a>
      </section>

      <AccountLogout />
    </div>
  );
}

export function FavoritesPage() {
  const { favorites, startFavoritesPractice, toggleFavorite } = useWords();
  const groups = useWordGroups(new Set(favorites));
  const [removing, setRemoving] = useState(false);
  const [message, setMessage] = useState("");

  async function remove(id: string, word: string) {
    if (removing) return;
    setRemoving(true);
    try {
      await toggleFavorite(id);
      setMessage(`已取消收藏 ${word}`);
    } catch {
      setMessage("未能取消收藏，请重试。");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="profile-home profile-favorites">
      <a className="back-link" href={`#${routes.progress}`}>
        <ArrowLeft size={16} aria-hidden="true" /> 返回我的
      </a>
      <h1>单词收藏</h1>
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
      {groups.length ? (
        <>
          <div className="profile-favorites-action">
            <button
              className="primary"
              disabled={removing}
              onClick={() => act(startFavoritesPractice())}
            >
              练收藏的词 <ArrowRight size={17} aria-hidden="true" />
            </button>
          </div>
          {groups.map(({ lexicon, entries }) => (
            <section className="panel favorite-group" key={lexicon.id}>
              <h2>{lexicon.title}</h2>
              <ul>
                {entries.map((entry) => (
                  <li key={entry.id} className="known-word-row">
                    <div>
                      <strong lang="en">{entry.english}</strong>
                      <span className="muted">{entry.chinese}</span>
                    </div>
                    <button
                      type="button"
                      className="secondary"
                      disabled={removing}
                      aria-label={`取消收藏 ${entry.english}`}
                      onClick={() => void remove(entry.id, entry.english)}
                    >
                      取消收藏
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <EmptyList>刷词时点一下收藏，单词就会出现在这里。</EmptyList>
      )}
    </div>
  );
}

function EmptyList({ children }: { children: string }) {
  return (
    <div>
      <p className="muted">{children}</p>
      <div className="profile-favorites-action">
        <a className="secondary" href={`#${routes.feed}`}>
          去刷词 <ArrowRight size={16} aria-hidden="true" />
        </a>
      </div>
    </div>
  );
}

export function KnownWordsPage() {
  const { learningUserId } = useWords();
  const { ids, setKnown } = useKnownWords(learningUserId);
  const groups = useWordGroups(ids);
  const [message, setMessage] = useState("");

  return (
    <div className="profile-home profile-favorites">
      <a className="back-link" href={`#${routes.progress}`}>
        <ArrowLeft size={16} aria-hidden="true" /> 返回我的
      </a>
      <h1>我会的词</h1>
      {message && (
        <p className="muted" role="status">
          {message}
        </p>
      )}
      {groups.length ? (
        groups.map(({ lexicon, entries }) => (
          <section className="panel favorite-group" key={lexicon.id}>
            <h2>{lexicon.title}</h2>
            <ul>
              {entries.map((entry) => (
                <li className="known-word-row" key={entry.id}>
                  <div>
                    <strong lang="en">{entry.english}</strong>
                    <span className="muted">{entry.chinese}</span>
                  </div>
                  <button
                    className="secondary"
                    aria-label={entry.english + " 重新刷"}
                    onClick={() => {
                      setMessage(
                        setKnown(entry.id, false)
                          ? "已加回刷词：" + entry.english
                          : "没有恢复成功，请重试。",
                      );
                    }}
                  >
                    重新刷
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <EmptyList>刷词时点「我会了」，就能在这里找回标记过的词。</EmptyList>
      )}
    </div>
  );
}
