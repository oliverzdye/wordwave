import { Camera, GraduationCap, Layers, UserRound } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Repository } from "../storage/repository";
import type { Book } from "../content/types";
import { AppProvider, useWords } from "./AppProvider";
import {
  bookIdFromRoute,
  bookUnitsFromExplore,
  isFullscreen,
  routes,
  tabForRoute,
} from "./routes";
import { PracticeHistoryPage, TodayPage } from "../features/today/TodayPage";
import { FavoritesPage, KnownWordsPage, ProgressPage } from "../features/progress/ProgressPage";
import { BookPicker } from "../features/books/BooksPage";
import { BookUnitsPage } from "../features/books/BookUnitsPage";
import { PracticePage } from "../features/practice/PracticePage";
import { ResultPage } from "../features/practice/ResultPage";
import { ReviewPage } from "../features/review/ReviewPage";
import { SettingsPage } from "../features/settings/SettingsPage";
import { Celebration } from "../features/rewards/Celebration";
import { localDate } from "../learning/review";
import { PwaStatus } from "../pwa/PwaStatus";
import { WordFeed } from "../features/feed/WordFeed";
import { ExplorePage } from "../features/feed/ExplorePage";
import { BackgroundPage } from "../features/feed/BackgroundPage";
import "../features/feed/feed.css";
import "./styles.css";
import "./day.css";

const navTabs = [
  { route: routes.feed, label: "刷词", Icon: Layers },
  { route: routes.explore, label: "探索", Icon: Camera },
  { route: routes.today, label: "练习", Icon: GraduationCap },
  { route: routes.progress, label: "我的", Icon: UserRound },
];

function Shell() {
  const {
    route,
    error,
    setError,
    durable,
    lexicons,
    snapshot,
    persist,
    go,
    repo,
    refresh,
    authUser,
    libraryOpen,
    openLibrary,
  } = useWords();
  const goalMetToday = snapshot.rewards.goalMetDates.includes(localDate());
  const prevGoalMet = useRef(goalMetToday);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (goalMetToday && !prevGoalMet.current) setCelebrate(true);
    prevGoalMet.current = goalMetToday;
  }, [goalMetToday]);
  const overlay = (
    <Celebration open={celebrate} onClose={() => setCelebrate(false)} />
  );
  const activeTab = tabForRoute(route);
  const navigation = (
    <nav className="feed-nav" aria-label="主导航">
      {navTabs.map(({ route: target, label, Icon }) => (
        <a
          key={target}
          href={`#${target}`}
          aria-current={activeTab === target ? "page" : undefined}
        >
          <Icon size={17} strokeWidth={1.65} />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );

  const notices = (!durable || error) && (
    <>
      {!durable && (
        <div className="warning" role="alert">
          本地保存不可用。当前记录只在本次打开期间保留，离开前请到「我的 → 词表与备份」下载备份。
        </div>
      )}
      {error && (
        <div className="warning" role="alert">
          {error}
          <button aria-label="关闭提示" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
    </>
  );

  if (route === routes.feed)
    return (
      <>
        <PwaStatus />
        {libraryOpen && <BookPicker />}
        <WordFeed
          key={authUser?.id ?? "guest"}
          navigation={navigation}
          overlay={overlay}
          notices={notices}
        />
      </>
    );

  const bookId = bookIdFromRoute(route);
  const bookLexicon = bookId
    ? lexicons.find((l) => encodeURIComponent(l.id) === bookId)
    : undefined;
  const session = snapshot.sessions.find(
    (s) => s.id === snapshot.preferences.activeSessionId,
  );
  const activeLexicon = [...lexicons, ...snapshot.lexiconHistory].find(
    (l) =>
      l.id === session?.lexiconId &&
      l.contentVersion === session?.contentVersion,
  );

  let page: ReactNode;
  if (route === routes.practice) {
    page =
      session && activeLexicon ? (
        session.phase === "finished" ? (
          <ResultPage session={session} />
        ) : (
          <PracticePage
            key={session.id}
            session={session}
            lexicon={activeLexicon}
            onSave={persist}
            onDraft={(index, draft) => repo.saveDraft(session.id, index, draft)}
            onReinforce={async (entryId) => {
              await repo.reinforce(session.id, entryId);
              await refresh();
            }}
            onExit={() => go(routes.today)}
          />
        )
      ) : (
        <div className="empty-state">
          <h1>还没有可以继续的练习</h1>
          <p>选一个词库，开始今天的练习。</p>
          <button className="primary" onClick={openLibrary}>
            选择词库
          </button>
        </div>
      );
  } else if (route === routes.review) {
    page = <ReviewPage />;
  } else if (route === routes.practiceHistory) {
    page = <PracticeHistoryPage />;
  } else if (route === routes.progress) {
    page = <ProgressPage />;
  } else if (route === routes.favorites) {
    page = <FavoritesPage />;
  } else if (route === routes.known) {
    page = <KnownWordsPage key={authUser?.id ?? "guest"} />;
  } else if (route === routes.profileData) {
    page = <SettingsPage />;
  } else if (bookId) {
    page = bookLexicon ? (
      <BookUnitsPage
        key={route}
        lexicon={bookLexicon}
        fromExplore={bookUnitsFromExplore(route)}
      />
    ) : (
      <TodayPage />
    );
  } else {
    page = <TodayPage />;
  }

  const fullscreen = isFullscreen(route);
  const backgroundReturn = {
    [routes.feedBackground]: routes.feed,
    [routes.profileBackground]: routes.progress,
  }[route];

  const body = backgroundReturn ? (
    <BackgroundPage returnTo={backgroundReturn} />
  ) : route === routes.explore ? (
    <div className="polly-page">
      {notices}
      <ExplorePage />
    </div>
  ) : (
    <div className="polly-page polly-existing wordtide-study-page">
      <header className="wordtide-study-heading">
        <div className="wordtide-study-brand" lang="en">
          <img src="/icons/icon-192.png" alt="" />
          WordWave
        </div>
      </header>
      {notices}
      {page}
    </div>
  );

  return (
    <>
      <PwaStatus />
      {libraryOpen && <BookPicker />}
      <main className="feed-viewport">
        <section className="feed-frame">
          {body}
          {backgroundReturn && notices && (
            <div className="feed-notices">{notices}</div>
          )}
          {(!fullscreen || route === routes.explore) && navigation}
          {overlay}
        </section>
      </main>
    </>
  );
}

export default function App(props: {
  repository?: Repository;
  catalog?: Book[];
}) {
  return (
    <AppProvider {...props}>
      <Shell />
    </AppProvider>
  );
}
