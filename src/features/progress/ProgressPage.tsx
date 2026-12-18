import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  Check,
  ChevronRight,
  Database,
  Image,
} from "lucide-react";
import { useState } from "react";
import { useWords, act } from "../../app/AppProvider";
import { visibleLexicons } from "../../learning/plans";
import { routes } from "../../app/routes";
import { ambientScenes, readFeedAppearance } from "../feed/AmbientArt";
import { useKnownWords } from "../feed/useKnownWords";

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
  const { favorites, authUser, syncStatus } = useWords();
  const groups = useWordGroups(new Set(favorites));
  const favoriteCount = groups.reduce(
    (count, { entries }) => count + entries.length,
    0,
  );
  const appearance = readFeedAppearance();
  const appearanceLabel = appearance.mode === "illustration"
    ? "漫画"
    : ambientScenes.find(({ id }) => id === appearance.scene)?.label;
  const identity = authUser
    ? `已登录 · ${syncStatus === "synced" ? "学习记录已同步" : "记录保存在本机并等待同步"}`
    : "游客模式 · 记录保存在本机";
  return (
    <div className="profile-home">
      <h1>我的</h1>
      <p className="local-badge">
        <span>{identity}</span>
      </p>
      <section className="profile-links" aria-label="我的单词">
        <a href={`#${routes.favorites}`}>
          <Bookmark size={18} aria-hidden="true" />
          <span>单词收藏</span>
          {favoriteCount > 0 && <small>{favoriteCount} 个词</small>}
          <ChevronRight size={16} aria-hidden="true" />
        </a>
        <a href={`#${routes.known}`}>
          <Check size={18} aria-hidden="true" />
          <span>我会的词</span>
          <ChevronRight size={16} aria-hidden="true" />
        </a>
      </section>

      <section className="profile-links" aria-label="偏好与设置">
        <a href={`#${routes.profileBackground}`}>
          <Image size={18} aria-hidden="true" />
          <span>刷词外观</span>
          <small>{appearance.theme === "day" ? "日间" : "夜间"} · {appearanceLabel}</small>
          <ChevronRight size={16} aria-hidden="true" />
        </a>
        <a href={`#${routes.profileData}`}>
          <Database size={18} aria-hidden="true" />
          <span>词表与备份</span>
          <ChevronRight size={16} aria-hidden="true" />
        </a>
      </section>
    </div>
  );
}

export function FavoritesPage() {
  const { favorites, startFavoritesPractice } = useWords();
  const groups = useWordGroups(new Set(favorites));

  return (
    <div className="profile-home profile-favorites">
      <a className="back-link" href={`#${routes.progress}`}>
        <ArrowLeft size={16} aria-hidden="true" /> 返回我的
      </a>
      <h1>单词收藏</h1>
      {groups.length ? (
        <>
          <div className="profile-favorites-action">
            <button
              className="primary"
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
                  <li key={entry.id}>
                    <strong lang="en">{entry.english}</strong>
                    <span>{entry.chinese}</span>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      ) : (
        <p className="muted">刷词时点一下收藏，单词就会出现在这里。</p>
      )}
    </div>
  );
}


export function KnownWordsPage() {
  const { authUser } = useWords();
  const { ids, setKnown } = useKnownWords(authUser?.id ?? null);
  const groups = useWordGroups(ids);
  const [message, setMessage] = useState("");

  return (
    <div className="profile-home profile-favorites">
      <a className="back-link" href={`#${routes.progress}`}>
        <ArrowLeft size={16} aria-hidden="true" /> 返回我的
      </a>
      <h1>我会的词</h1>
      <p className="muted" role="status">{message}</p>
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
                      setMessage(setKnown(entry.id, false)
                        ? "已加回刷词：" + entry.english
                        : "没有恢复成功，请重试。");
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
        <p className="muted">刷词时点「我会了」，就能在这里找回标记过的词。</p>
      )}
    </div>
  );
}
