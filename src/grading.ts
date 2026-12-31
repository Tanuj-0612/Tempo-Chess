import { Chess, type Move } from "chess.js";
import type { Color, Line, Row } from "./model";
export const chance = (cp: number) => 100 / (1 + Math.exp(-0.00368208 * cp));
export const accuracy = (loss: number) =>
  loss <= 0
    ? 100
    : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));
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
export function gameAccuracy(rows: Row[], color: Color) {
  const chances = rows
    .map((r) => chance(r.before))
    .concat(chance(rows.at(-1)!.after));
  const width = Math.max(2, Math.min(8, Math.floor(rows.length / 10)));
  let weighted = 0,
    weights = 0,
    inverse = 0,
    n = 0;
  rows.forEach((r, i) => {
    if (r.color !== color) return;
    const cells = chances.slice(
      Math.max(0, i + 2 - width),
      Math.max(width, i + 2),
    );
    const mean = cells.reduce((a, b) => a + b, 0) / cells.length;
    const deviation = Math.sqrt(
      cells.reduce((a, b) => a + (b - mean) ** 2, 0) / cells.length,
    );
    const weight = Math.min(12, Math.max(0.5, deviation)),
      v = accuracy(r.loss);
    weighted += weight * v;
    weights += weight;
    inverse += 1 / v;
    n++;
  });
  return n ? Math.round((weighted / weights + n / inverse) * 5) / 10 : null;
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
  if (grade === "Book") return "This position appears in the opening catalog.";
  if (grade === "Brilliant")
    return "A sound sacrifice. Even if the opponent takes the piece, Stockfish sees compensation.";
  if (grade === "Great")
    return "This was the only move Stockfish found that kept the advantage or held the position.";
  if (grade === "Miss")
    return (
      "The previous move gave you a winning chance. " +
      top.san +
      " would have kept it."
    );
  if (grade === "Best") {
    if (new Chess(move.before).moves().length === 1)
      return "The only legal move in this position.";
    return (
      "Stockfish’s first choice." + (after.isCheck() ? " It gives check." : "")
    );
  }
  if (loss < 5)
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
