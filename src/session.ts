import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import type { Game, Library, Score, Row, Drill } from "./model";
import { scoreGame } from "./accuracy";
import type { Build } from "./engine";

export type Quality = "Quick" | "Deep";
export type Result = {
  rows: Row[];
  accuracy: Score;
  drill?: Drill | null;
  quality: Quality;
  build: Build;
  elapsed: number;
};
type Snapshot = {
  user: string;
  days: number;
  synced: number;
  games: Game[];
  reviews: [string, Result][];
  partial?: boolean;
};
const storageKey = "tempo.session.v2";
const listeners = new Set<() => void>();
let warning = "";
export function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
export const storageMessage = () => warning;
function warn(s: string) {
  if (warning !== s) {
    warning = s;
    listeners.forEach((f) => f());
  }
}
const partial =
  "Tab storage is full. Some games or reviews will be lost on refresh. Reviewed games are saved first.";
const unavailable =
  "Tab storage unavailable. Games and reviews will be lost on refresh.";
function restore(): Snapshot | undefined {
  try {
    const raw = sessionStorage.getItem(storageKey);
    if (!raw) return;
    const snapshot = JSON.parse(
      strFromU8(gunzipSync(strToU8(raw, true))),
    ) as Snapshot;
    if (!Array.isArray(snapshot.games) || !Array.isArray(snapshot.reviews))
      throw Error();
    // Recompute accuracy from saved engine lines on reload. This upgrades
    // older reviews without invalidating move labels or starting Stockfish.
    if (snapshot.reviews.length) {
      const games = new Map(
        snapshot.games.map((g) => [gameKey(snapshot.user, g), g]),
      );
      for (const [key, result] of snapshot.reviews) {
        const game = games.get(JSON.parse(key)[0]);
        if (game) result.accuracy = scoreGame(result.rows, game);
      }
    }
    if (snapshot.partial) warn(partial);
    return snapshot;
  } catch {
    warn(unavailable);
  }
}
const saved = restore();
export const restored: Library | undefined = saved && {
  user: saved.user,
  days: saved.days,
  synced: saved.partial ? 0 : saved.synced,
  games: saved.games,
  running: false,
  known: saved.games.length,
  error: "",
  progress: "",
};
let library = restored;
const reviews = new Map<string, Result>(saved?.reviews);
export function gameKey(user: string, g: Game) {
  return JSON.stringify([
    "grading-v4",
    user,
    g.id,
    g.start,
    g.moves,
    g.wr,
    g.br,
  ]);
}
export const reviewKey = (
  user: string,
  g: Game,
  build: Build,
  quality: Quality,
) => JSON.stringify([gameKey(user, g), build, quality]);
export function lookup(user: string, g: Game, build: Build, quality: Quality) {
  return reviews.get(reviewKey(user, g, build, quality));
}
export function scoresFor(lib: Library) {
  const scores: Record<string, Score> = {};
  const current = new Map([...reviews].map(([k, v]) => [JSON.parse(k)[0], v]));
  if (current.size)
    for (const g of lib.games) {
      const result = current.get(gameKey(lib.user, g));
      if (result)
        scores[g.id] = {
          ...result.accuracy,
          drill: result.drill,
          blunders: result.rows.filter(
            (r) => r.color === g.color && r.grade === "Blunder",
          ).length,
        };
    }
  return scores;
}
export function saveReview(user: string, g: Game, result: Result) {
  const k = reviewKey(user, g, result.build, result.quality);
  reviews.delete(k);
  reviews.set(k, result);
  persist();
  listeners.forEach((f) => f());
}
export function saveLibrary(lib: Library) {
  library = lib;
  persist();
}
function persist() {
  if (!library) return;
  const { user, days, synced, games } = library;
  const order = new Map(games.map((g) => [gameKey(user, g), g]));
  const entries = [...reviews].filter(([key]) => order.has(JSON.parse(key)[0]));
  // Replace the snapshot atomically. If the quota is exceeded, shrink the
  // library before dropping older reviews and keep their matching games.
  function write(snapshot: Snapshot) {
    try {
      sessionStorage.setItem(
        storageKey,
        strFromU8(
          gzipSync(strToU8(JSON.stringify(snapshot)), { level: 1 }),
          true,
        ),
      );
      warn(snapshot.partial ? partial : "");
      return true;
    } catch (e) {
      if ((e as Error).name !== "QuotaExceededError") throw e;
      return false;
    }
  }
  try {
    if (write({ user, days, synced, games, reviews: entries })) return;
    const priority = new Set(
      entries.map(([k]) => order.get(JSON.parse(k)[0])!),
    );
    const rest = games.filter((g) => !priority.has(g));
    while (rest.length > 1 || (rest.length && priority.size)) {
      rest.length = Math.floor(rest.length / 2);
      if (
        write({
          user,
          days,
          synced,
          games: [...priority, ...rest],
          reviews: entries,
          partial: true,
        })
      )
        return;
    }
    while (entries.length > 1) {
      entries.splice(0, Math.ceil(entries.length / 2));
      const keep = new Set(entries.map(([k]) => order.get(JSON.parse(k)[0])!));
      if (
        write({
          user,
          days,
          synced,
          games: [...keep],
          reviews: entries,
          partial: true,
        })
      )
        return;
    }
    sessionStorage.removeItem(storageKey);
    warn(unavailable);
  } catch {
    warn(unavailable);
  }
}
