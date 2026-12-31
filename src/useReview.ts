import { useEffect, useState, useSyncExternalStore } from "react";
import { review } from "./review";
import { gameKey, lookup, type Quality, type Result } from "./session";
import { useEngine, build as currentBuild, type Build } from "./engine";
import type { Game } from "./model";

type Job = {
  status: "idle" | "starting" | "running" | "complete" | "failed" | "cancelled";
  quality: Quality;
  done: number;
  elapsed: number;
  result?: Result;
  error?: string;
};
type Task = { controller: AbortController; job: Job; wake?: () => void };
const tasks = new Map<string, Task>();
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());
function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
// The most recently opened review owns the next engine search. Older
// reviews suspend between positions, keeping their boards and evaluations.
const priority: Task[] = [];
function promote(task: Task) {
  if (task.controller.signal.aborted || task.job.status === "failed") return;
  const index = priority.indexOf(task);
  if (index >= 0) priority.splice(index, 1);
  priority.push(task);
  task.wake?.();
}
function release(task: Task) {
  const index = priority.indexOf(task);
  if (index < 0) return;
  priority.splice(index, 1);
  task.wake?.();
  priority.at(-1)?.wake?.();
}

function cancelTask(task: Task) {
  task.controller.abort();
  release(task);
  task.job = { ...task.job, status: "cancelled" };
  notify();
}
export function cancelReviews() {
  for (const task of tasks.values()) cancelTask(task);
  tasks.clear();
  notify();
}
// Review jobs belong to this tab, so leaving the board doesn't lose progress.
// The engine still serializes individual searches, including live analysis.
function schedule(
  user: string,
  game: Game,
  build: Build,
  quality: Quality,
  again = false,
) {
  const id = gameKey(user, game),
    previous = tasks.get(id);
  if (!again && previous?.job.quality === quality) {
    promote(previous);
    return;
  }
  if (previous) cancelTask(previous);
  tasks.delete(id);
  const cached = lookup(user, game, build, quality);
  if (cached) {
    notify();
    return;
  }
  const task: Task = {
    controller: new AbortController(),
    job: { status: "starting", quality, done: 0, elapsed: 0 },
  };
  tasks.set(id, task);
  promote(task);
  notify();
  void (async () => {
    const { signal } = task.controller;
    if (signal.aborted) return;
    let started = performance.now();
    const waitForTurn = async () => {
      while (priority.at(-1) !== task) {
        signal.throwIfAborted();
        const paused = performance.now();
        await new Promise<void>((resolve) => {
          task.wake = resolve;
        });
        task.wake = undefined;
        started += performance.now() - paused;
      }
      signal.throwIfAborted();
    };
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
    const tick = setInterval(() => {
      if (signal.aborted || task.wake) return;
      task.job = { ...task.job, elapsed: performance.now() - started };
      notify();
    }, 500);
    try {
      if (currentBuild() !== build)
        throw Error("Engine changed. Retry the review.");
      await review(user, game, quality, signal, update, waitForTurn);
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
      release(task);
      notify();
    }
  })();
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
