import { Chess } from "chess.js";
import { loadCatalog, booked, exercise } from "./catalog";
import { budget, build, initialize, search } from "./engine";
import {
  chance,
  classify,
  explain,
  gameAccuracy,
  sacrificeCaptures,
} from "./grading";
import type { Game, Row, Drill } from "./model";
import { saveReview, type Quality, type Result } from "./session";

export async function review(
  user: string,
  g: Game,
  quality: Quality,
  signal: AbortSignal,
  progress: (n: number) => void,
): Promise<Result> {
  const start = performance.now();
  await Promise.all([initialize(), loadCatalog()]);
  signal.throwIfAborted();
  const engine = build(),
    deep = quality === "Deep",
    ms = budget * (deep ? 4 : 1);
  const evaluate = (board: Chess, tactical = false, only?: string) => {
    if (engine !== build()) throw Error("Engine changed. Restart review.");
    return search({
      board,
      signal,
      depth: deep ? (tactical ? 18 : 16) : tactical ? 15 : 12,
      ms: tactical ? ms * 2 : ms,
      count: only ? 1 : 2,
      only,
    });
  };
  const board = new Chess(g.start);
  let current = await evaluate(board),
    inBook = true,
    drill: Drill | undefined;
  const rows: Row[] = [];
  for (const [i, san] of g.moves.entries()) {
    signal.throwIfAborted();
    const move = board.move(san);
    const following = await evaluate(board),
      top = current[0],
      reply = following[0];
    const sign = move.color === "w" ? 1 : -1,
      color = sign === 1 ? "white" : "black";
    const expected = chance(sign * top.cp),
      played = chance(sign * reply.cp);
    const best = top.uci === move.lan,
      loss = best ? 0 : Math.max(0, expected - played);
    inBook = inBook && i < 40 && booked(move.after) && loss <= 2;
    let great = false,
      brilliant = false;
    if (!inBook && loss <= 2 && current.length > 1 && !board.isGameOver()) {
      if (
        best &&
        expected >= 43 &&
        expected - chance(sign * current[1].cp) >= 15
      ) {
        board.undo();
        const check = await evaluate(board, true);
        board.move(san);
        great =
          check.length > 1 &&
          check[0].uci === move.lan &&
          chance(sign * check[0].cp) - chance(sign * check[1].cp) >= 15;
      }
      for (const c of sacrificeCaptures(move, board, expected)) {
        const accepted = await evaluate(board, true, c.lan);
        if (chance(sign * accepted[0].cp) >= expected - 3) {
          brilliant = true;
          break;
        }
      }
    }
    const miss =
      i > 0 && rows[i - 1].loss >= 10 && expected >= 75 && played < 65;
    const grade = classify(loss, best, inBook, brilliant, great, miss);
    if (
      !drill &&
      i < 40 &&
      g.color === color &&
      ["Mistake", "Blunder", "Miss"].includes(grade)
    ) {
      const candidate = exercise(move.before, i, san, top.san);
      if (candidate.line) drill = { ...candidate, grade };
    }
    rows.push({
      san,
      color,
      grade,
      best: top,
      before: top.cp,
      after: reply.cp,
      mate: reply.mate,
      loss: +loss.toFixed(3),
      explanation: explain(board, move, top, reply, grade, loss),
    });
    current = following;
    progress(i + 1);
  }
  signal.throwIfAborted();
  const result = {
    rows,
    accuracy: {
      white: gameAccuracy(rows, "white"),
      black: gameAccuracy(rows, "black"),
    },
    quality,
    build: engine,
    drill,
    elapsed: performance.now() - start,
  };
  saveReview(user, g, result);
  return result;
}
