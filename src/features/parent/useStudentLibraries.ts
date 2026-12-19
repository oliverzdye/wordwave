import { checkCancelled } from "./account-request";
import { useCallback, useEffect, useState } from "react";
import type { Lexicon } from "../../content/types";
import {
  loadStudentCourse,
  loadStudentCourses,
  studentLibraryMessage,
  type StudentAccess,
  type StudentCourse,
} from "./student-library";

type Catalog = {
  courses: StudentCourse[];
  status: "ready" | "error";
  error?: string;
};
type CourseState = { lexicon?: Lexicon; error?: string; loading?: boolean };
type Run = {
  access: StudentAccess;
  revision: number;
  controller: AbortController;
  requests: Map<string, Promise<Lexicon>>;
};

const emptyCourses: StudentCourse[] = [];
const emptyStates: Record<string, CourseState> = {};

export function useStudentLibraries(access: StudentAccess | null) {
  const [revision, setRevision] = useState(0);
  const [run, setRun] = useState<Run>();
  const [catalog, setCatalog] = useState<{ run: Run; value: Catalog }>();
  const [states, setStates] = useState<{
    run: Run;
    values: Record<string, CourseState>;
  }>();

  useEffect(() => {
    if (!access) return;
    const controller = new AbortController();
    const next = {
      access,
      revision,
      controller,
      requests: new Map<string, Promise<Lexicon>>(),
    };
    setRun(next);
    loadStudentCourses(access, controller.signal).then(
      (courses) => {
        if (!controller.signal.aborted)
          setCatalog({ run: next, value: { courses, status: "ready" } });
      },
      (error) => {
        if (!controller.signal.aborted)
          setCatalog({
            run: next,
            value: {
              courses: [],
              status: "error",
              error: studentLibraryMessage(error),
            },
          });
      },
    );
    return () => controller.abort();
  }, [access, revision]);

  const active =
    access && run?.access === access && run.revision === revision
      ? run
      : undefined;
  const activeCatalog =
    active && catalog?.run === active ? catalog.value : undefined;
  const courseStates =
    active && states?.run === active ? states.values : emptyStates;
  const openCourse = useCallback(
    (course: StudentCourse): Promise<Lexicon> => {
      if (!active || !activeCatalog?.courses.includes(course))
        return Promise.reject(new Error("学生端词库已变更，请重新选择。"));
      const existing = active.requests.get(course.id);
      if (existing) return existing;

      function update(value: CourseState) {
        if (!active || active.controller.signal.aborted) return;
        setStates((prev) => ({
          run: active,
          values: {
            ...(prev?.run === active ? prev.values : {}),
            [course.id]: value,
          },
        }));
      }

      const promise = loadStudentCourse(
        active.access,
        course,
        active.controller.signal,
      ).then(
        (lexicon) => {
          checkCancelled(active.controller.signal);
          update({ lexicon });
          return lexicon;
        },
        (error) => {
          active.requests.delete(course.id);
          update({ error: studentLibraryMessage(error, true) });
          throw error;
        },
      );
      active.requests.set(course.id, promise);
      update({ loading: true });
      return promise;
    },
    [active, activeCatalog],
  );

  return {
    courses: activeCatalog?.courses ?? emptyCourses,
    status: access ? (activeCatalog?.status ?? "loading") : "idle",
    error: activeCatalog?.error,
    courseStates,
    openCourse,
    refresh: () => setRevision((value) => value + 1),
  } as const;
}
