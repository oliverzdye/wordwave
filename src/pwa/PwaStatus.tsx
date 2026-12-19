import { useEffect, useRef, useState } from "react";
import { normalizeRoute, routes } from "../app/routes";
import { useWords } from "../app/AppProvider";
import { readDraft } from "../features/practice/draft";
import { canApplyUpdate, registerPwa, reloadPage } from "./register";
import { cleanupLegacyAudioCaches } from "./legacy-audio-cache";

/** Background updates have no user-facing prompt or blocking saving state. */
export function PwaStatus() {
  const { snapshot, durable, repo, route, libraryOpen } = useWords();
  const [pending, setPending] = useState(false);
  const latest = useRef({ snapshot, durable, repo, route });
  latest.current = { snapshot, durable, repo, route };
  const flushing = useRef<Promise<boolean> | undefined>(undefined);
  const reloading = useRef(false);
  useEffect(() => {
    if (!import.meta.env.PROD || import.meta.env.MODE === "ios") return;
    let live = true;
    let dispose: (() => void) | undefined;
    void cleanupLegacyAudioCaches();
    void registerPwa(() => {
      if (live) setPending(true);
    })
      .then((result) => {
        dispose = result.dispose;
        if (!live) dispose();
      })
      .catch(() => {
        /* Registration failure never blocks learning. */
      });
    return () => {
      live = false;
      dispose?.();
    };
  }, []);
  useEffect(() => {
    if (!pending || libraryOpen || !canApplyUpdate(route, durable, true)) return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let timeout: ReturnType<typeof setTimeout> | undefined;
    const feed = normalizeRoute(route) === routes.feed;
    // Let a swipe and its cursor write finish before replacing the feed.
    let idleAfter = Date.now() + 1500;
    const activity = () => {
      idleAfter = Date.now() + 1500;
    };
    const events = ["pointerdown", "pointerup", "touchend", "keydown", "wheel"];
    if (feed)
      for (const name of events)
        addEventListener(name, activity, { passive: true });
    const safe = () => {
      const current = latest.current;
      const focused = document.activeElement;
      const editing =
        focused instanceof HTMLElement &&
        (focused.matches("input, textarea, select") ||
          focused.isContentEditable);
      return (
        canApplyUpdate(current.route, current.durable, feed) &&
        current.repo.durable !== false &&
        navigator.onLine &&
        document.visibilityState !== "hidden" &&
        !document.querySelector("dialog[open], [aria-modal=true]") &&
        (!feed ||
          (Date.now() >= idleAfter &&
            !document.querySelector(
              ".feed-swipe-hint, .feed-status-actions, .feed-stage:active",
            ))) &&
        !editing
      );
    };
    async function flush() {
      const current = latest.current;
      // Repository reads wait for queued saves, including coach drafts.
      const data = await current.repo.read();
      if (!safe()) return false;
      const active = data.sessions.find(
        (s) => s.id === latest.current.snapshot.preferences.activeSessionId,
      );
      const draft = active && readDraft(active);
      if (active && draft) {
        const saved = await current.repo.saveDraft(
          active.id,
          active.index,
          draft,
        );
        if (!saved.durable) return false;
      }
      return safe();
    }
    async function attempt() {
      if (cancelled || reloading.current) return;
      try {
        if (safe()) {
          // Reuse a slow save instead of queuing more writes on every retry.
          flushing.current ??= flush().finally(() => {
            flushing.current = undefined;
          });
          const saved = await Promise.race([
            flushing.current,
            new Promise<false>((resolve) => {
              timeout = setTimeout(() => resolve(false), 5000);
            }),
          ]);
          clearTimeout(timeout);
          if (!cancelled && saved && safe()) {
            reloading.current = true;
            reloadPage();
            return;
          }
        }
      } catch {
        /* Save failures defer refresh; the app stays fully usable. */
      }
      clearTimeout(timeout);
      if (!cancelled)
        retry = setTimeout(() => void attempt(), feed ? 1500 : 10000);
    }
    void attempt();
    return () => {
      cancelled = true;
      if (feed) for (const name of events) removeEventListener(name, activity);
      clearTimeout(retry);
      clearTimeout(timeout);
    };
  }, [pending, route, durable, repo, libraryOpen]);
  return null;
}
