import { useEffect, useState } from "react";
import type { Color, Game } from "./model";
import { lessons } from "./lessons";

export type Entry = Pick<Game, "eco" | "final" | "last" | "id"> & {
  name: string;
};
export type Opening = Entry & {
  moves: string[];
  side: Color;
  level: string;
  family: string;
  order: number;
};
export type Mode =
  "Learn" | "Practice" | "Test" | "Random" | "Mistakes" | "Stockfish";
export type Session = {
  line: Opening;
  mode: Mode;
  side: Color;
  start?: number;
};
export type Stat = {
  correct: number;
  attempts: number;
  missed: number[];
  stage: number;
  due: number;
};
type Progress = { stars: string[]; stats: Record<string, Stat> };
const days = [0, 1, 3, 7, 14, 30];
export const statId = (line: Opening, side: Color) => side + " " + line.id;
export const numberMove = (i: number, san: string) =>
  Math.floor(i / 2 + 1) + (i % 2 ? "..." : ".") + san;
export const colorAt = (i: number): Color => (i % 2 ? "black" : "white");
export const prettyMoves = (moves: string[]) =>
  moves.map((m, i) => (i % 2 ? m : numberMove(i, m))).join(" ");
export const round = (n: number, d: number) =>
  d ? Math.round((100 * n) / d) + "%" : "—";
export const mastery = (stage: number) => round(stage, days.length - 1);
export function prepare(rows: Entry[]) {
  const ids = Object.keys(lessons);
  return rows
    .map((row) => {
      const guide = lessons[row.id],
        moves = row.id.split(" ");
      const side: Color =
        guide?.side ??
        (moves.length > 1 && /Defense|Defence/.test(row.name)
          ? "black"
          : "white");
      return {
        ...row,
        moves,
        family: row.name.split(":")[0],
        side,
        level:
          guide?.level ??
          (moves.length < 7
            ? "Beginner"
            : moves.length < 14
              ? "Intermediate"
              : "Advanced"),
        order: guide ? ids.indexOf(row.id) : 100,
      };
    })
    .sort(
      (a, b) =>
        a.order - b.order ||
        a.name.localeCompare(b.name) ||
        a.moves.length - b.moves.length,
    );
}
const blank = (): Progress => ({ stars: [], stats: {} });
export function useTraining(user: string) {
  const key = "tempo.openings.v1." + user;
  const [data, update] = useState<Progress>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "null");
      if (Array.isArray(saved?.stars) && saved.stats) return saved;
    } catch {}
    return blank();
  });
  const [temporary, report] = useState(false);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(data));
      report(false);
    } catch {
      report(true);
    }
  }, [data, key]);
  function star(id: string) {
    update((p) => ({
      ...p,
      stars: p.stars.includes(id)
        ? p.stars.filter((s) => s !== id)
        : [...p.stars, id],
    }));
  }
  function record(
    { line, side, mode, start }: Session,
    index: number,
    clean: boolean,
    finished: boolean,
  ) {
    if (mode === "Learn" && !finished) return;
    const id = statId(line, side),
      now = Date.now();
    update((p) => {
      const old = p.stats[id] ?? {
        correct: 0,
        attempts: 0,
        missed: [],
        stage: 0,
        due: 0,
      };
      const s = { ...old };
      if (mode !== "Learn") {
        s.attempts++;
        if (clean) {
          s.correct++;
          s.missed = s.missed.filter((i) => i !== index);
        } else {
          if (!s.missed.includes(index)) s.missed = [...s.missed, index];
          s.stage = 0;
          s.due = now;
        }
      }
      if (finished && !s.missed.length && mode !== "Mistakes" && !start) {
        s.stage =
          mode === "Learn"
            ? Math.max(s.stage, 1)
            : Math.min(days.length - 1, s.stage + 1);
        if (mode !== "Learn" || !old.stage)
          s.due = now + days[s.stage] * 86400000;
      }
      return { ...p, stats: { ...p.stats, [id]: s } };
    });
  }
  return { data, temporary, record, star };
}
export type Training = ReturnType<typeof useTraining>;

// Prefer lines where the opponent makes the first change, so the user can
// follow the opening they chose before having to recognize a new response.
export function branches(line: Opening, side: Color, all: Opening[]) {
  const other = all.filter(
    (l) => l.id !== line.id && l.moves.length > (side === "black" ? 1 : 0),
  );
  const changes = other
    .map((l) => {
      const shared = l.moves.findIndex((m, i) => m !== line.moves[i]);
      return {
        line: l,
        shared,
        reply:
          shared >= 0 &&
          shared + 1 < l.moves.length &&
          colorAt(shared) !== side,
      };
    })
    .filter((x) => x.shared >= 1);
  const family = changes.filter((x) => x.line.family === line.family);
  const pool = family.some((x) => x.reply) ? family : changes;
  const responses = pool
    .filter((x) => x.reply)
    .sort((a, b) => b.shared - a.shared);
  const alternatives = other.filter(
    (l) =>
      l.family === line.family ||
      l.id.startsWith(line.id + " ") ||
      line.id.startsWith(l.id + " "),
  );
  return {
    options: alternatives.length ? alternatives : changes.map((x) => x.line),
    random: responses.slice(0, 40).map((x) => x.line),
  };
}
