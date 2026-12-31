import {
  confidence,
  continuation,
  directLoss,
  narrowChoice,
  practicalLoss,
  trickyFork,
} from "./context";
import { chance, scoreGame } from "./accuracy";
import { Chess } from "chess.js";
import { loadCatalog, booked, exercise } from "./catalog";
import { budget, build, initialize, search } from "./engine";
import {
  contextualGrade,
  outcomeChange,
  mateEvent,
  materialGain,
  classify,
  explain,
  sacrificeCaptures,
} from "./grading";
import type { Game, Row, Drill, Line } from "./model";
import { saveReview, type Quality, type Result } from "./session";

export async function review(
  user: string,
  g: Game,
  quality: Quality,
  signal: AbortSignal,
  progress: (n: number) => void,
  waitForTurn?: () => Promise<void>,
): Promise<Result> {
  let start = performance.now();
  await Promise.all([initialize(), loadCatalog()]);
  signal.throwIfAborted();
  progress(0);
  const engine = build(),
    deep = quality === "Deep",
    ms = budget * (deep ? 4 : 1);
  const limits = deep
    ? { normal: 16, verify: 21, mate: 24 }
    : { normal: 12, verify: 17, mate: 20 };
  const evaluate = async (
    board: Chess,
    tactical = false,
    only?: string,
    probe = false,
  ) => {
    if (waitForTurn) {
      const waiting = performance.now();
      await waitForTurn();
      start += performance.now() - waiting;
    }
    if (engine !== build()) throw Error("Engine changed. Restart review.");
    return search({
      board,
      signal,
      depth: probe ? limits.mate : tactical ? limits.verify : limits.normal,
      ms: probe ? Math.max(450, ms * 2) : tactical ? ms * 2 : ms,
      count: only ? 1 : 2,
      only,
    });
  };
  const board = new Chess(g.start);
  // A quiet pawn push can close a flight square or freeze a pawn.
  // Search those candidates independently when a large lead masks a mate.
  async function probeMate(lines: Line[]) {
    const top = lines[0],
      side = board.turn(),
      sign = side === "w" ? 1 : -1;
    if (
      !top.uci ||
      top.cp * sign < 450 ||
      (top.mate && Math.abs(top.mate) <= 3)
    )
      return lines;
    const king = board
      .board()
      .flat()
      .find((p) => p?.type === "k" && p.color !== side)!.square;
    const candidates = board.moves({ verbose: true }).filter((m) => {
      if (m.piece !== "p" || m.captured || m.promotion) return false;
      const ahead = +m.to[1] + sign;
      const front = board.get((m.to[0] + ahead) as typeof m.to);
      return (
        (front?.type === "p" && front.color !== side) ||
        (Math.abs(m.to.charCodeAt(0) - king.charCodeAt(0)) <= 2 &&
          Math.abs(ahead - Number(king[1])) <= 1)
      );
    });
    if (!candidates.length) return lines;
    const [probe] = await evaluate(
      board,
      true,
      candidates.map((m) => m.lan).join(" "),
      true,
    );
    if (
      !probe.mate ||
      probe.mate * sign <= 0 ||
      Math.abs(probe.mate) >= Math.abs(top.mate ?? Infinity)
    )
      return lines;
    return [probe, ...lines.filter((l) => l.uci !== probe.uci)];
  }
  // Settle both endpoints before grading either adjacent move. A position
  // only needs one verification search, even in a run of consecutive errors.
  type Position = { lines: Line[]; verified: boolean };
  const positions: Position[] = [
    { lines: await probeMate(await evaluate(board)), verified: false },
  ];
  const initial: number[] = [];
  const verify = async (position: Position) => {
    if (position.verified || !position.lines[0].uci) return;
    if (!position.lines[0].mate) {
      position.lines = await probeMate(await evaluate(board, true));
    }
    position.verified = true;
  };
  const inspect = async (i: number) => {
    const previous = positions[i];
    const move = board.move(g.moves[i]);
    const sign = move.color === "w" ? 1 : -1;
    const odds = (cp: number) => chance(sign * cp, sign === 1 ? g.wr : g.br);
    const next = { lines: await evaluate(board), verified: false };
    const difference = () =>
      odds(previous.lines[0].cp) - odds(next.lines[0].cp);
    const swing = difference();
    initial.push(Math.max(0, swing));
    if (
      Math.abs(swing) >= 8 ||
      ((move.captured || board.isCheck() || move.promotion) &&
        Math.abs(swing) >= 4) ||
      previous.lines[0].mate
    ) {
      await verify(next);
    } else next.lines = await probeMate(next.lines);
    const reply = next.lines[0];
    const allowsMate =
      reply.mate !== null && reply.mate * sign < 0 && !previous.lines[0].mate;
    if (allowsMate || Math.max(swing, difference()) >= 8) {
      if (!next.verified) await verify(next);
      board.undo();
      await verify(previous);
      const [first, second] = previous.lines;
      if (
        allowsMate &&
        first.uci === move.lan &&
        second &&
        second.mate === null
      ) {
        const [alt] = await evaluate(board, true, second.uci);
        if (alt.mate === null) previous.lines = [alt, first];
      }
      board.move(move.lan);
    }
    positions.push(next);
  };
  let inBook = true,
    drill: Drill | undefined;
  const rows: Row[] = [];
  const replay = new Chess(g.start);
  await inspect(0);
  for (const [i, san] of g.moves.entries()) {
    signal.throwIfAborted();
    if (i + 1 < g.moves.length) await inspect(i + 1);
    const move = replay.move(san);
    const sign = move.color === "w" ? 1 : -1,
      color = sign === 1 ? "white" : "black";
    const rating = sign === 1 ? g.wr : g.br;
    const odds = (cp: number) => chance(sign * cp, rating);
    const current = positions[i].lines,
      following = positions[i + 1].lines;
    const top = current[0],
      reply = following[0];
    const expected = odds(top.cp),
      played = odds(reply.cp);
    const best = top.uci === move.lan,
      raw = best ? 0 : Math.max(0, expected - played);
    const event = mateEvent(top, reply, sign, best);
    const narrow = narrowChoice(current, odds);
    const followUp = raw >= 8 ? continuation(rows, move) : undefined;
    const immediate = raw >= 8 && directLoss(move, reply);
    const difficult =
      narrow ||
      !!followUp ||
      (!immediate &&
        reply.pv.length >= 4 &&
        materialGain(move.after, reply) < 2);
    const loss =
      raw < 8
        ? raw
        : practicalLoss({
            rating,
            expected,
            played,
            difficult,
            directLoss: immediate,
            mate: top.mate !== null || reply.mate !== null,
          });
    const certainty =
      raw >= 8 && positions[i].verified && positions[i + 1].verified
        ? confidence(initial[i], raw, top, reply, limits.verify)
        : undefined;
    inBook = inBook && !event && i < 40 && booked(move.after) && loss <= 2;
    let great = false,
      brilliant = false;
    if (
      !event &&
      !inBook &&
      loss <= 2 &&
      current.length > 1 &&
      !replay.isGameOver()
    ) {
      if (best && expected >= 43 && expected - odds(current[1].cp) >= 15) {
        replay.undo();
        const check = positions[i].verified
          ? current
          : await evaluate(replay, true);
        replay.move(san);
        great =
          check.length > 1 &&
          check[0].uci === move.lan &&
          odds(check[0].cp) - odds(check[1].cp) >= 15;
      }
      for (const c of sacrificeCaptures(move, replay, expected)) {
        const accepted = await evaluate(replay, true, c.lan);
        if (odds(accepted[0].cp) >= expected - 3) {
          brilliant = true;
          break;
        }
      }
    }
    const missedGain =
      !best &&
      !followUp &&
      loss >= 6 &&
      expected >= 50 &&
      materialGain(move.before, top) >= 2 &&
      materialGain(move.before, { ...reply, pv: [move.lan, ...reply.pv] }) <= 0;
    const miss =
      i > 0 && rows[i - 1].loss >= 10 && expected >= 75 && played < 65;
    let grade = contextualGrade(
      classify(loss, best, inBook, brilliant, great, miss),
      expected,
      played,
      event,
      missedGain,
      loss,
    );
    if (
      (grade === "Inaccuracy" || grade === "Good") &&
      trickyFork(
        move,
        replay,
        top,
        narrowChoice(following, (cp) => 100 - odds(cp)),
      )
    )
      grade = "Tricky";
    if (
      grade === "Blunder" &&
      certainty === "Limited" &&
      !immediate &&
      !event &&
      loss < 30
    )
      grade = "Mistake";
    const outcome = best || event ? "" : outcomeChange(expected, played);
    const detail = explain(replay, move, top, reply, grade, raw);
    const context =
      followUp && !event && loss > 10
        ? "The chance created by " +
          followUp +
          " was still there after the exchange."
        : narrow && !event && loss > 10 && grade === "Mistake" && !outcome
          ? top.san + " was much stronger than the other candidates."
          : "";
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
      confidence: certainty,
      replyDepth: reply.depth,
      explanation: [outcome, context, detail].filter(Boolean).join(" "),
    });

    progress(i + 1);
  }
  signal.throwIfAborted();
  const result = {
    rows,
    accuracy: scoreGame(rows, g),
    quality,
    build: engine,
    drill,
    elapsed: performance.now() - start,
  };
  saveReview(user, g, result);
  return result;
}
