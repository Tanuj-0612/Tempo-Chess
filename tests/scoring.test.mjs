import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { accuracy, chance, gameAccuracy, classify } from "../src/grading.ts";

// Reference outputs from review.py with identical losses and evaluations.
const ref = JSON.parse(
  readFileSync(new URL("grade-reference.json", import.meta.url)),
);
test("all ten move classes match the reference", () => {
  assert.equal(new Set(ref.cases.map((x) => x[1])).size, 10);
  for (const [args, expected] of ref.cases)
    assert.equal(classify(...args), expected);
});
test("accuracy and win chances match the reference", () => {
  for (const color of ["white", "black"])
    assert.equal(gameAccuracy(ref.rows, color), ref[color]);
  assert.equal(accuracy(0), 100);
  assert.equal(chance(0), 50);
  assert.equal(gameAccuracy(ref.rows.slice(0, 1), "black"), null);
});
