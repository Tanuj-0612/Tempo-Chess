import test from "node:test";
import assert from "node:assert/strict";
import { calibrate } from "../scripts/calibrate.mjs";
import { gameAccuracy } from "../src/accuracy.ts";

function sample(n) {
  const wr = 650,
    br = 1100;
  const moves = Array.from({ length: 5 }, () => [
    { color: "white", before: 0, after: -100, san: "a3", best: { san: "e4" } },
    { color: "black", before: -100, after: 0, san: "a6", best: { san: "e5" } },
  ]).flat();
  const rows = moves.map(({ color, before, after }) => ({
    color,
    before,
    after,
    best: false,
    loss: 0,
  }));
  return Array.from({ length: n }, (_, index) => ({
    index,
    build: "Lite",
    quality: "Quick",
    wr,
    br,
    rows,
    reference: {
      white: gameAccuracy(moves, "white", wr, 1.3),
      black: gameAccuracy(moves, "black", br, 1.3),
    },
  }));
}

test("training recovers a known scale without seeing the example or either player's held-out targets", () => {
  const games = sample(31);
  const report = calibrate(games);
  assert.equal(report.scale, 1.3);
  assert.equal(report.training.games, 20);
  assert.equal(report.validation.games, 10);
  assert.equal(report.validation.candidate.mae, 0);
  assert.equal(report.validation.candidate.within5, 20);
  assert.ok(report.validation.independent.mae > 0);
  assert.ok(report.validation.previous.mae > report.validation.independent.mae);
  for (const g of games.slice(0, 11)) g.reference = { white: 100, black: 100 };
  const changed = calibrate(games.reverse());
  assert.deepEqual(changed.training, report.training);
  assert.equal(changed.scale, report.scale);
  assert.equal(changed.validation.previous.mae, 0);
  assert.ok(changed.validation.candidate.mae > 0);
  assert.deepEqual(
    changed.example.map((x) => x.target),
    [100, 100],
  );
});

test("smaller batches split by game and reject mixed or incomplete measurements", () => {
  const games = sample(20);
  const report = calibrate(games);
  assert.equal(report.training.games, 13);
  assert.equal(report.validation.games, 7);
  assert.equal(report.example, undefined);
  assert.throws(() => calibrate(games.slice(1)));
  for (const change of [
    { index: 1 },
    { build: "Full" },
    { quality: "Deep" },
    { reference: { white: 80 } },
    { rows: [] },
  ]) {
    assert.throws(() =>
      calibrate([{ ...games[0], ...change }, ...games.slice(1)]),
    );
  }
});
