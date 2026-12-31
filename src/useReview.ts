import { useEffect, useState, useSyncExternalStore } from "react";
import { review } from "./review";
import { gameKey, lookup, type Quality, type Result } from "./session";
import { useEngine, build as currentBuild, type Build } from "./engine";
import type { Game } from "./model";

type Job = {
  status: "idle" | "queued" | "running" | "complete" | "failed" | "cancelled";
  quality: Quality;
  done: number;
  elapsed: number;
  result?: Result;
  error?: string;
};
type Task = { controller: AbortController; job: Job };
const tasks = new Map<string, Task>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
let queue = Promise.resolve();
function cancelTask(task: Task) {
  task.controller.abort();
  task.job = { ...task.job, status: "cancelled" };
  notify();
}
export function cancelReviews() {
  for (const task of tasks.values()) cancelTask(task);
  tasks.clear();
  notify();
}
// Review jobs belong to this tab, so leaving the board doesn't lose progress.
// Serialize whole games while allowing live positions between searches.
function schedule(
  user: string,
  game: Game,
  build: Build,
  quality: Quality,
  again = false,
) {
  const id = gameKey(user, game),
    previous = tasks.get(id);
  if (!again && previous?.job.quality === quality) return;
  if (previous) cancelTask(previous);
  tasks.delete(id);
  const cached = lookup(user, game, build, quality);
  if (cached) {
    notify();
    return;
  }
  const task: Task = {
    controller: new AbortController(),
    job: { status: "queued", quality, done: 0, elapsed: 0 },
  };
  tasks.set(id, task);
  notify();
  queue = queue.then(async () => {
    const { signal } = task.controller;
    if (signal.aborted) return;
    const started = performance.now();
    const update = (done: number) => {
      if (signal.aborted) return;
      task.job = {
        ...task.job,
        status: "running",
        done,
        elapsed: performance.now() - started,
      };
      notify();
    };
    update(0);
    const tick = setInterval(() => update(task.job.done), 500);
    try {
      if (currentBuild() !== build)
        throw Error("Engine changed. Retry the review.");
      await review(user, game, quality, signal, update);
      if (tasks.get(id) === task) tasks.delete(id);
    } catch (e) {
      if (!signal.aborted)
        task.job = {
          ...task.job,
          status: "failed",
          error: (e as Error).message,
        };
    } finally {
      clearInterval(tick);
      notify();
    }
  });
}
export function useReview(user: string, game: Game, active: boolean) {
  const { build } = useEngine();
  const id = gameKey(user, game);
  const [quality, setQuality] = useState<Quality>(
    () =>
      tasks.get(id)?.job.quality ??
      (lookup(user, game, build, "Deep") && !lookup(user, game, build, "Quick")
        ? "Deep"
        : "Quick"),
  );
  const pending = useSyncExternalStore(subscribe, () => tasks.get(id)?.job);
  const selected = lookup(user, game, build, quality);
  const result =
    selected ??
    lookup(user, game, build, quality === "Deep" ? "Quick" : "Deep");
  useEffect(() => {
    if (active && game.id && !selected) schedule(user, game, build, quality);
  }, [user, game, build, quality, active, selected]);
  const job: Job = pending
    ? { ...pending, result }
    : {
        status: selected ? "complete" : "idle",
        quality,
        done: 0,
        elapsed: 0,
        result,
      };
  return {
    job,
    run: (q: Quality) => {
      setQuality(q);
      schedule(user, game, build, q, true);
    },
    cancel: () => {
      const task = tasks.get(id);
      if (task) cancelTask(task);
    },
  };
}
