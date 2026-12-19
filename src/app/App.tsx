import {
  ArrowLeft,
  ArrowRight,
  Camera,
  GraduationCap,
  Layers,
  UserRound,
} from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Repository } from "../storage/repository";
import type { Book } from "../content/types";
import { AppProvider, useWords } from "./AppProvider";
import {
  bookIdFromRoute,
  bookUnitsFromExplore,
  isAccountSubpage,
  isFullscreen,
  routes,
  tabForRoute,
} from "./routes";
import { PracticeHistoryPage, TodayPage } from "../features/today/TodayPage";
import {
  FavoritesPage,
  KnownWordsPage,
  ProgressPage,
} from "../features/progress/ProgressPage";
import { BookPicker } from "../features/books/BooksPage";
import { BookUnitsPage } from "../features/books/BookUnitsPage";
import { PracticePage } from "../features/practice/PracticePage";
import { ResultPage } from "../features/practice/ResultPage";
import { ReviewPage } from "../features/review/ReviewPage";
import {
  AccountStudentsPage,
  AuthPage,
} from "../features/parent/ParentAuthPanel";
import { Celebration } from "../features/rewards/Celebration";
import { localDate } from "../learning/review";
import { PwaStatus } from "../pwa/PwaStatus";
import { WordFeed } from "../features/feed/WordFeed";
import { ExplorePage } from "../features/feed/ExplorePage";
import { BackgroundPage } from "../features/feed/BackgroundPage";
import "../features/feed/feed.css";
import "./styles.css";
import "./day.css";
import "./navigation.css";

const navTabs = [
  { route: routes.feed, label: "刷词", Icon: Layers },
  { route: routes.explore, label: "探索", Icon: Camera },
  { route: routes.today, label: "练习", Icon: GraduationCap },
  { route: routes.progress, label: "我的", Icon: UserRound },
];

function UnavailablePage({
  title,
  detail,
  fromExplore,
}: {
  title: string;
  detail: string;
  fromExplore?: boolean;
}) {
  return (
    <section className="route-recovery">
      <h1>{title}</h1>
      <p>{detail}</p>
      <div>
        {fromExplore && (
          <a href={`#${routes.explore}`}>
            <ArrowLeft size={16} /> 返回探索
          </a>
        )}
        <a className="primary" href={`#${routes.today}`}>
          返回练习 <ArrowRight size={16} />
        </a>
      </div>
    </section>
  );
}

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
    learningUserId,
    libraryOpen,
    loadingBooks,
    studentLibraries,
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
  const activeTab =
    route === routes.practice ? routes.today : tabForRoute(route);
  const navigation = (
    <nav className="feed-nav" aria-label="主导航">
      {navTabs.map(({ route: target, label, Icon }) => (
        <a
          key={target}
          href={`#${target}`}
          aria-current={activeTab === target ? "page" : undefined}
        >
          <Icon size={18} strokeWidth={1.7} aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );

  const notices = (!durable || error) && (
    <>
      {!durable && (
        <div className="warning" role="alert">
          本地保存不可用。当前记录只在本次打开期间保留。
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
          key={learningUserId ?? "guest"}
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
        <UnavailablePage
          title={session ? "暂时打不开这次练习" : "还没有进行中的练习"}
          detail={
            session
              ? "练习进度已保留，请回到练习页重新加载词库。"
              : "回到练习页，选择词库并开始今天的练习。"
          }
        />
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
    page = <KnownWordsPage key={learningUserId ?? "guest"} />;
  } else if (route === routes.parentAccount) {
    page = <AuthPage />;
  } else if (route === routes.accountStudents) {
    page = <AccountStudentsPage />;
  } else if (bookId) {
    page = bookLexicon ? (
      <BookUnitsPage
        key={route}
        lexicon={bookLexicon}
        fromExplore={bookUnitsFromExplore(route)}
      />
    ) : Object.values(loadingBooks).some(Boolean) ||
      studentLibraries.status === "loading" ? (
      <p role="status">正在打开词库…</p>
    ) : (
      <UnavailablePage
        title="暂时打不开这个词库"
        detail="请检查网络，或回到练习页选择其他词库。"
        fromExplore={bookUnitsFromExplore(route)}
      />
    );
  } else {
    page = <TodayPage />;
  }

  const fullscreen =
    isFullscreen(route) &&
    (route !== routes.practice || !!(session && activeLexicon));
  const subpage = isAccountSubpage(route);
  const backgroundReturn = {
    [routes.feedBackground]: routes.feed,
    [routes.profileBackground]: routes.progress,
  }[route];

  const body = backgroundReturn ? (
    <BackgroundPage returnTo={backgroundReturn} />
  ) : subpage ? (
    <div key={route} className="polly-page account-subpage">
      {notices}
      {page}
    </div>
  ) : (
    <div
      key={route}
      className={route === routes.explore ? "polly-page explore-page" : "polly-page polly-existing wordtide-study-page"}
    >
      <header className="wordtide-study-heading">
        <div className="wordtide-study-brand" lang="en">
          <img src="/icons/icon-192.png" alt="" />
          WordWave
        </div>
      </header>
      {notices}
      {route === routes.explore ? <ExplorePage /> : page}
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
          {(!fullscreen || route === routes.explore) && !subpage && navigation}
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
