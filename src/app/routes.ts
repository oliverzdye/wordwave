/**
 * 主导航入口为刷词、探索、练习和我的。
 * 旧版设置链接归到「我的」。
 * 练习首页沿用 #today，兼容已保存的链接。
 */
export const routes = {
  today: "today",
  books: "books",
  progress: "progress",
  favorites: "progress/favorites",
  known: "progress/known",
  profileBackground: "progress/background",
  parentAccount: "parent/account",
  accountStudents: "account/students",
  feedBackground: "mode/feed/background",
  feed: "mode/feed",
  explore: "mode/explore",
  practice: "practice",
  review: "review",
  practiceHistory: "today/history",
} as const;

export type NavTab = (typeof routes)["feed" | "explore" | "today" | "progress"];
export function bookRoute(lexiconId: string, source?: "explore") {
  return (
    "books/" + encodeURIComponent(lexiconId) + (source ? "?view=explore" : "")
  );
}

export function bookUnitsFromExplore(route: string) {
  return new URLSearchParams(route.split("?")[1]).get("view") === "explore";
}

/** 教材详情页里正在看的词表 ID（原始 hash 片段，已编码）。 */
export function bookIdFromRoute(route: string) {
  return route.startsWith("books/") ? route.slice(6).split("?")[0] : null;
}

const legacy: Record<string, string> = {
  feed: routes.feed,
  "feed/practice": routes.today,
  today: routes.today,
  "feed/books": routes.feed,
  library: routes.progress,
  books: routes.progress,
  "feed/explore": routes.explore,
  "feed/profile": routes.progress,
  progress: routes.progress,
  "progress/data": routes.progress,
  settings: routes.progress,
  "settings/data": routes.progress,
  parent: routes.progress,
  "parent/data": routes.progress,
  "parent/background": routes.profileBackground,
  "feed/background": routes.profileBackground,
  "feed/background/settings": routes.profileBackground,
  practice: routes.practice,
  review: routes.review,
  "review?from=progress": routes.review,
};

/** 把任意 hash（可带 #）映射到当前路由表；不识别的地址回到练习首页。 */
export function normalizeRoute(raw: string): string {
  const route = raw.replace(/^#/, "");
  if (!route) return routes.feed;
  const [path, query] = route.split("?");
  if (path.startsWith("coach/")) return routes.feed;
  if (path === routes.books || path.startsWith("books/")) {
    const from = new URLSearchParams(query).get("from");
    if (from === "feed" || from === "today" || from === "explore")
      return routes[from];
  }
  if (route.startsWith("words/")) return normalizeRoute("books/" + route.slice(6));
  if (path.startsWith("books/") && path.length > 6) return route;
  if (Object.hasOwn(legacy, route)) return legacy[route];
  if (Object.hasOwn(legacy, path)) return legacy[path];
  return Object.values<string>(routes).includes(path) ? path : routes.today;
}

export function tabForRoute(route: string): NavTab | null {
  if (bookIdFromRoute(route) !== null)
    return bookUnitsFromExplore(route) ? routes.explore : routes.today;
  if (
    route === routes.feed ||
    route === routes.explore ||
    route === routes.progress
  )
    return route;
  if (route === routes.today || route === routes.review || route === routes.practiceHistory)
    return routes.today;
  if (
    route === routes.favorites ||
    route === routes.known ||
    route === routes.parentAccount ||
    route === routes.accountStudents
  )
    return routes.progress;
  return null;
}

/** 全屏模式使用独立的学习界面，刷词页空闲时可应用更新。 */
export function isFullscreen(route: string) {
  return (
    route === routes.feed ||
    route === routes.explore ||
    route === routes.feedBackground ||
    route === routes.profileBackground ||
    route === routes.practice
  );
}

/** 登录与选择学员是「我的」的任务型子页，不显示底部导航。 */
export function isAccountSubpage(route: string) {
  return route === routes.parentAccount || route === routes.accountStudents;
}
