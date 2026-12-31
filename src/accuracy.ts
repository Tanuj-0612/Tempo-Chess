import type { Color, Game, Row } from "./model";

// A heuristic for conversion difficulty, neutral at 1500. Mate stays decisive.
export function chance(cp: number, rating = 1500) {
  const skill = rating > 0 ? Math.max(400, Math.min(2400, rating)) : 1500;
  const scale = 1 + (skill - 1500) / 4000;
  return 100 / (1 + Math.exp(-0.00368208 * scale * cp));
}

export const accuracy = (loss: number) =>
  loss <= 0
    ? 100
    : Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * loss) - 3.1669));

// This aggregate is also used by the calibration tool to reconstruct historical scores.
export function aggregateAccuracy(
  rows: (Pick<Row, "color" | "before" | "after"> & { loss: number })[],
  color: Color,
  rating = 1500,
  scale = 1,
) {
  if (!rows.length) return null;
  const chances = rows
    .map((r) => chance(r.before, rating))
    .concat(chance(rows.at(-1)!.after, rating));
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
      v = accuracy(r.loss * scale);
    weighted += weight * v;
    weights += weight;
    inverse += 1 / v;
    n++;
  });
  return n ? Math.round((weighted / weights + n / inverse) * 5) / 10 : null;
}

// Accuracy sees engine evidence only. Never pass the review's adjusted
// penalty, difficulty, confidence or move classification to this calculation.
type Evaluation = Pick<Row, "color" | "before" | "after" | "san"> & {
  best: { san: string };
};
export function engineLoss(
  row: Pick<Row, "color" | "before" | "after">,
  isBest: boolean,
  rating: number,
) {
  if (isBest) return 0;
  const sign = row.color === "white" ? 1 : -1;
  return Math.max(
    0,
    chance(sign * row.before, rating) - chance(sign * row.after, rating),
  );
}
export function gameAccuracy(
  rows: Evaluation[],
  color: Color,
  rating = 1500,
  scale = 1,
) {
  const observations = rows.map((row) => ({
    color: row.color,
    before: row.before,
    after: row.after,
    loss: engineLoss(row, row.san === row.best.san, rating),
  }));
  return aggregateAccuracy(observations, color, rating, scale);
}
export function scoreGame(rows: Evaluation[], game: Pick<Game, "wr" | "br">) {
  return {
    white: gameAccuracy(rows, "white", game.wr),
    black: gameAccuracy(rows, "black", game.br),
  };
}
