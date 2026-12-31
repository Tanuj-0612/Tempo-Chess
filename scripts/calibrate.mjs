import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { aggregateAccuracy, engineLoss } from "../src/accuracy.ts";

const colors = ["white", "black"];
const validScore = (n) => Number.isFinite(n) && n >= 0 && n <= 100;
const mean = (values) => values.reduce((a, b) => a + b, 0) / values.length;
const round = (n) => Number(n.toFixed(2));

function observations(g) {
  const measured = g.rows.map((r) => ({
    ...r,
    loss: engineLoss(r, r.best, r.color === "white" ? g.wr : g.br),
  }));
  return colors.map((c) => {
    const rating = c === "white" ? g.wr : g.br;
    return {
      target: g.reference[c],
      previous: aggregateAccuracy(g.rows, c, rating),
      predict: (scale) => aggregateAccuracy(measured, c, rating, scale),
    };
  });
}

function errors(sample, scale) {
  return sample.map(
    (o) => (scale === null ? o.previous : o.predict(scale)) - o.target,
  );
}
function evaluate(sample, scale) {
  const diff = errors(sample, scale);
  return {
    mae: round(mean(diff.map(Math.abs))),
    bias: round(mean(diff)),
    within5: diff.filter((d) => Math.abs(d) <= 5).length,
  };
}

export function calibrate(input) {
  const games = [...input].sort((a, b) => a.index - b.index);
  if (
    games.length < 20 ||
    games.length > 31 ||
    games.some(
      (g, i) =>
        g.index !== i ||
        !["Lite", "Full"].includes(g.build) ||
        !["Quick", "Deep"].includes(g.quality) ||
        g.build !== games[0].build ||
        g.quality !== games[0].quality ||
        ![g.wr, g.br].every(Number.isFinite) ||
        !colors.every(
          (c) =>
            validScore(g.reference?.[c]) && g.rows.some((r) => r.color === c),
        ) ||
        g.rows.some(
          (r) =>
            !colors.includes(r.color) ||
            ![r.before, r.after].every(Number.isFinite) ||
            typeof r.best !== "boolean" ||
            !validScore(r.loss),
        ),
    )
  )
    throw Error(
      "Expected 20–31 complete, consecutively indexed games from a single review configuration",
    );
  const { build, quality } = games[0];
  // Keep both players together. An extra example never participates in selection or validation.
  const example = games.length === 31 ? observations(games.shift()) : null;
  const split = Math.round(games.length / 3);
  const train = games.slice(split).flatMap(observations);
  const validation = games.slice(0, split).flatMap(observations);
  const candidates = Array.from({ length: 31 }, (_, i) => (10 + i) / 20);
  const [winner] = candidates
    .map((scale) => ({
      scale,
      error: mean(errors(train, scale).map(Math.abs)),
    }))
    .sort(
      (a, b) =>
        a.error - b.error || Math.abs(a.scale - 1) - Math.abs(b.scale - 1),
    );
  const scale = winner.scale;
  function report(sample) {
    return {
      games: sample.length / 2,
      previous: evaluate(sample, null),
      independent: evaluate(sample, 1),
      candidate: evaluate(sample, scale),
    };
  }
  return {
    build,
    quality,
    scale,
    training: report(train),
    validation: report(validation),
    example: example?.map(({ target, previous, predict }, i) => ({
      color: colors[i],
      target,
      previous,
      independent: predict(1),
      candidate: predict(scale),
    })),
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const data = JSON.parse(
    readFileSync(process.argv[2] || ".calibration/measurements.json", "utf8"),
  );
  console.log(JSON.stringify(calibrate(data), null, 2));
}
