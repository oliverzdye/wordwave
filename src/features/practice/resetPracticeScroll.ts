// Questions and results share a scroll container and a route. Only reset on mount.
export function resetPracticeScroll(element: HTMLElement | null) {
  const viewport = element?.closest(".wordtide-study-page");
  if (viewport) viewport.scrollTop = 0;
}
