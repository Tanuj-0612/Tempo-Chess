import { Chess, type Move } from "chess.js";
import type { Line, Row } from "./model";

type Assessment = {
  rating: number;
  expected: number;
  played: number;
  difficult: boolean;
  directLoss: boolean;
  mate: boolean;
};

// Keep the engine score untouched. For less experienced players a difficult
// advantage is less likely to be converted than an immediate material win.
export function practicalLoss({
  rating,
  expected,
  played,
  difficult,
  directLoss,
  mate,
}: Assessment) {
  const loss = Math.max(0, expected - played);
  if (mate || directLoss || (expected >= 75 && played <= 25)) return loss;
  if (expected <= 20 || played >= 80) return Math.min(10, loss);
  if (!difficult || loss <= 10 || !rating || rating < 0) return loss;
  // Keep ordinary inaccuracies unchanged and the loss monotone. For a
  // difficult conversion, discount only the portion beyond a mistake.
  // The discount tapers from two thirds at 800 to zero at 1800.
  const discount = (2 / 3) * Math.max(0, Math.min(1, (1800 - rating) / 1000));
  return loss - (loss - 10) * discount;
}

// At most one move worth of exchanges. Count the material already taken by
// the mover as well, so an equal trade is never called a hanging piece.
const values = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 0 };
function gain(m: Move) {
  return (
    (m.captured ? values[m.captured] : 0) +
    (m.promotion ? values[m.promotion] - 1 : 0)
  );
}
export function directLoss(move: Move, reply: Line) {
  if (!reply.uci) return false;
  const b = new Chess(move.after);
  const capture = b.move(reply.uci);
  if (gain(capture) - gain(move) < 2) return false;
  return !b
    .moves({ verbose: true })
    .some(
      (m) => m.to === capture.to && gain(capture) - gain(move) - gain(m) < 2,
    );
}

export function narrowChoice(lines: Line[], odds: (cp: number) => number) {
  return lines.length > 1 && odds(lines[0].cp) - odds(lines[1].cp) >= 12;
}

// Follow a concrete opportunity through a capture and recapture. The
// intervening moves must preserve the advantage.
export function continuation(rows: Row[], move: Move) {
  const [start, take, retake] = rows.slice(-3);
  if (
    !retake ||
    start.loss < 10 ||
    take.loss > 5 ||
    retake.loss > 5 ||
    !take.san.includes("x") ||
    !retake.san.includes("x")
  )
    return;
  const sign = move.color === "w" ? 1 : -1;
  if ([start.after, take.after, retake.after].some((cp) => sign * cp < 150))
    return;
  const square = (san: string) => san.match(/x([a-h][1-8])/)?.[1];
  if (!square(take.san) || square(take.san) !== square(retake.san)) return;
  return start.san;
}

export function confidence(
  firstLoss: number,
  verifiedLoss: number,
  before: Line,
  after: Line,
  depth: number,
) {
  if (
    Math.abs(firstLoss - verifiedLoss) > 8 ||
    Math.min(before.depth, after.depth) < depth - 3
  )
    return "Limited";
  if (
    Math.abs(firstLoss - verifiedLoss) <= 4 &&
    Math.abs(before.depth - after.depth) <= 2
  )
    return "High";
  return "Moderate";
}

// Require a new fork and a clear gap between the opponent's two best
// replies. A simple recapture or a forced response is insufficient.
export function trickyFork(
  move: Move,
  after: Chess,
  top: Line,
  narrowReply: boolean,
) {
  if (!narrowReply || move.captured || move.piece === "k") return false;
  function fork(board: Chess, m: Move) {
    return (
      board
        .board()
        .flat()
        .filter(
          (p) =>
            p &&
            p.color !== m.color &&
            p.type !== "p" &&
            board.attackers(p.square, m.color).includes(m.to),
        ).length >= 2
    );
  }
  if (!fork(after, move)) return false;
  const preferred = new Chess(move.before);
  return !fork(preferred, preferred.move(top.uci));
}
