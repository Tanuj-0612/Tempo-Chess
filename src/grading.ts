import { Chess, type Move } from "chess.js";
import type { Line } from "./model";
// Fixed visual scale for both players. Roughly 95% at a ten-pawn lead.
export const barPower = (cp: number) =>
  Math.abs(cp) >= 10000 ? Math.sign(cp) : 0.98 * Math.tanh(cp / 625);

export function mateEvent(top: Line, reply: Line, sign: number, best: boolean) {
  if (best || reply.mate === 0) return;
  const before = (top.mate ?? 0) * sign,
    after = (reply.mate ?? 0) * sign;
  if (before > 0 && before <= 5 && after <= 0) return "missed";
  if (after < 0 && after >= -5 && before >= 0) return "allowed";
}

export function contextualGrade(
  base: string,
  expected: number,
  played: number,
  event: ReturnType<typeof mateEvent>,
  missedGain: boolean,
  loss = expected - played,
) {
  if (event === "missed") return "Miss";
  if (event === "allowed") return loss > 20 ? "Blunder" : "Mistake";
  if (
    base === "Best" ||
    base === "Book" ||
    base === "Great" ||
    base === "Brilliant" ||
    base === "Miss"
  )
    return base;
  // Avoid describing a lost game as a missed material gain.
  if (expected >= 40 && played < 20 && loss > 20) return "Blunder";
  if (missedGain) return "Miss";
  return base;
}
export function outcomeChange(expected: number, played: number) {
  if (expected >= 75 && played <= 55)
    return played <= 25
      ? "This turns a winning position into a likely loss."
      : "This gives up a winning advantage.";
  if (expected >= 40 && expected <= 60 && played < 20)
    return "The position was roughly level. The opponent now has a decisive advantage.";
  return "";
}
export function classify(
  loss: number,
  best = false,
  book = false,
  brilliant = false,
  great = false,
  miss = false,
) {
  if (book && loss <= 2) return "Book";
  if (brilliant && loss <= 2) return "Brilliant";
  if (great && best) return "Great";
  if (miss && loss >= 10) return "Miss";
  if (best) return "Best";
  return loss <= 2
    ? "Excellent"
    : loss <= 5
      ? "Good"
      : loss <= 10
        ? "Inaccuracy"
        : loss <= 20
          ? "Mistake"
          : "Blunder";
}
const value = { k: 0, p: 1, n: 3, b: 3, r: 5, q: 9 };
export function sacrificeCaptures(move: Move, after: Chess, expected: number) {
  const price = value[move.piece],
    gain = move.captured ? value[move.captured] : 0;
  if (
    price <= 1 ||
    price <= gain ||
    expected < 47 ||
    expected > 90 ||
    new Chess(move.before).isCheck()
  )
    return [];
  return after.moves({ verbose: true }).filter((c) => {
    if (c.to !== move.to || !c.captured) return false;
    const taken = new Chess(c.after);
    return !taken
      .moves({ verbose: true })
      .some((m) => m.to === move.to && gain + value[c.piece] >= price);
  });
}
const names = {
  p: "pawn",
  r: "rook",
  b: "bishop",
  n: "knight",
  q: "queen",
  k: "king",
};
// Describe only concrete features in the engine line. Avoid counting a
// temporary capture if the last available move is a possible recapture.
export function materialGain(fen: string, line: Line) {
  const b = new Chess(fen),
    side = b.turn();
  let gain = 0;
  for (const token of line.pv.slice(0, 6)) {
    const m = b.move(token);
    gain +=
      (m.color === side ? 1 : -1) *
      ((m.captured ? value[m.captured] : 0) +
        (m.promotion ? value[m.promotion] - 1 : 0));
    if (b.turn() === side && !m.captured && !b.isCheck()) return gain;
  }
  return 0;
}
function positional(move: Move, after: Chess) {
  const us = move.color;
  const attacks = after
    .board()
    .flat()
    .filter(
      (p) =>
        p &&
        p.color !== us &&
        p.type !== "p" &&
        after.attackers(p.square, us).includes(move.to),
    );
  if (attacks.length >= 2)
    return (
      move.san +
      " forks the " +
      names[attacks[0]!.type] +
      " on " +
      attacks[0]!.square +
      " and the " +
      names[attacks[1]!.type] +
      " on " +
      attacks[1]!.square +
      "."
    );
  if (move.piece === "p") {
    const ahead = move.to[0] + (Number(move.to[1]) + (us === "w" ? 1 : -1));
    const pawn = after.get(ahead as Move["to"]);
    if (pawn?.type === "p" && pawn.color !== us)
      return move.san + " blocks the opposing pawn on " + ahead + ".";
  }
  if (
    move.piece === "r" &&
    !after
      .board()
      .flat()
      .some((p) => p?.type === "p" && p.square[0] === move.to[0])
  )
    return "The rook takes the open " + move.to[0] + "-file.";
  if (move.captured) {
    const previous = after.history({ verbose: true }).at(-2);
    if (previous?.captured && previous.to === move.to)
      return (
        "This recaptures the " + names[move.captured] + " on " + move.to + "."
      );
  }
  return "";
}

// Only describe a king-side weakness if the actual principal variation
// contains the capture and the supporting piece or queen entry.
function kingAttack(fen: string, line: Line) {
  const board = new Chess(fen);
  const attacker = board.turn();
  const king = board
    .board()
    .flat()
    .find((p) => p?.type === "k" && p.color !== attacker)!.square;
  const adjacent = (sq: string) =>
    Math.abs(sq.charCodeAt(0) - king.charCodeAt(0)) <= 1 &&
    Math.abs(+sq[1] - Number(king[1])) <= 1;
  const sequence: string[] = [];
  let exposed = "";
  for (const token of line.pv.slice(0, 5)) {
    const m = board.move(token);
    sequence.push(m.san);
    if (m.color !== attacker) {
      if (m.piece === "k") break;
      if (m.piece === "p" && m.captured && adjacent(m.from)) exposed = m.from;
      continue;
    }
    if (
      exposed &&
      m.piece === "q" &&
      Math.abs(m.to.charCodeAt(0) - king.charCodeAt(0)) <= 2 &&
      Math.abs(+m.to[1] - Number(king[1])) <= 3
    ) {
      return (
        sequence.join(" ") +
        " pulls the " +
        exposed +
        " pawn away from the king and brings the queen to " +
        m.to +
        "."
      );
    }
    if (m.captured === "p" && adjacent(m.to) && board.isCheck()) {
      const support = board.attackers(m.to, attacker)[0];
      if (support) {
        return (
          sequence.join(" ") +
          " takes a pawn next to the king with check. The " +
          names[board.get(support)!.type] +
          " on " +
          support +
          " guards " +
          m.to +
          ", so the king cannot recapture."
        );
      }
    }
  }
  return "";
}

export function explain(
  after: Chess,
  move: Move,
  top: Line,
  response: Line,
  grade: string,
  loss: number,
) {
  if (after.isCheckmate())
    return "Checkmate. The king is in check and has no legal escape.";
  const event = mateEvent(
    top,
    response,
    move.color === "w" ? 1 : -1,
    top.uci === move.lan,
  );
  if (event === "missed") {
    const b = new Chess(move.before);
    const feature = positional(b.move(top.san), b);
    const continuation = new Chess(move.after);
    const capture = response.san ? continuation.move(response.san) : null;
    let consequence = move.san + " gives up that forced finish.";
    if (capture?.captured && capture.to === move.to) {
      const canTrade =
        capture.piece === capture.captured &&
        continuation
          .moves({ verbose: true })
          .some((m) => m.to === capture.to && m.captured);
      consequence = canTrade
        ? move.san +
          " allows a " +
          names[capture.piece] +
          " exchange after " +
          capture.san +
          " instead."
        : move.san +
          " lets the opponent take the " +
          names[capture.captured] +
          " with " +
          capture.san +
          " instead.";
    }
    return [
      feature,
      (feature ? "It" : top.san) +
        " forces mate in " +
        Math.abs(top.mate!) +
        ".",
      consequence,
    ]
      .filter(Boolean)
      .join(" ");
  }
  if (event === "allowed")
    return (
      move.san +
      " allows " +
      response.san +
      " with mate in " +
      Math.abs(response.mate!) +
      ". Try " +
      top.san +
      " instead."
    );
  if (after.isDraw())
    return (
      "The position is drawn by " +
      (after.isStalemate()
        ? "stalemate"
        : after.isInsufficientMaterial()
          ? "insufficient material"
          : after.isThreefoldRepetition()
            ? "repetition"
            : "the 50-move rule") +
      "."
    );
  if (grade === "Tricky")
    return (
      positional(move, after) +
      " The opponent needs a precise reply. Stockfish prefers " +
      top.san +
      "."
    );
  if (grade === "Book") return "This position appears in the opening catalog.";
  if (grade === "Brilliant")
    return "A sound sacrifice. Even if the opponent takes the piece, Stockfish sees compensation.";
  if (grade === "Great")
    return "This was the only move Stockfish found that kept the advantage or held the position.";
  if (grade === "Miss" && materialGain(move.before, top) >= 2)
    return (
      top.san +
      " wins material in the engine line. Compare the exchanges after " +
      move.san +
      "."
    );
  if (grade === "Miss")
    return (
      "The previous move gave you a winning chance. " +
      top.san +
      " would have kept it."
    );
  if (grade === "Best") {
    if (new Chess(move.before).moves().length === 1)
      return "The only legal move in this position.";
    const detail = positional(move, after);
    if (detail) return detail;
    return (
      "Stockfish’s first choice." + (after.isCheck() ? " It gives check." : "")
    );
  }
  if (grade === "Mistake" || grade === "Blunder") {
    const opportunity = kingAttack(move.before, top);
    if (opportunity) return opportunity;
    const danger = kingAttack(move.after, response);
    if (danger) return danger + " Consider " + top.san + " instead.";
  }
  if (loss < 5 && move.captured) {
    const detail = positional(move, after);
    if (detail) return detail + " Stockfish prefers " + top.san + ".";
  }
  if (loss < 5 && grade !== "Mistake" && grade !== "Blunder")
    return "A playable move. Stockfish slightly prefers " + top.san + ".";
  const reply = new Chess(move.after).move(response.san);
  if (reply.san.endsWith("#"))
    return (
      "This allows " +
      response.san +
      ", checkmate in one. Try " +
      top.san +
      " instead."
    );
  if (top.mate === (move.color === "w" ? 1 : -1))
    return "There was a checkmate in one with " + top.san + ".";
  if (
    reply.captured &&
    !reply.isEnPassant() &&
    !new Chess(reply.after)
      .moves({ verbose: true })
      .some((m) => m.to === reply.to && m.captured)
  )
    return (
      response.san +
      " can take the " +
      names[reply.captured] +
      " on " +
      reply.to +
      " without an immediate recapture."
    );
  return (
    "Estimated winning chances fell by " +
    Math.round(loss) +
    " percentage points. Compare " +
    top.san +
    " with the game move."
  );
}
