import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  accuracy,
  chance,
  aggregateAccuracy,
  gameAccuracy,
  scoreGame,
} from "../src/accuracy.ts";
import { Chess } from "chess.js";
import {
  confidence,
  continuation,
  directLoss,
  narrowChoice,
  practicalLoss,
  trickyFork,
} from "../src/context.ts";
import {
  barPower,
  mateEvent,
  materialGain,
  explain,
  contextualGrade,
  outcomeChange,
  classify,
} from "../src/grading.ts";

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
    assert.equal(aggregateAccuracy(ref.rows, color), ref[color]);
  assert.equal(accuracy(0), 100);
  assert.equal(chance(0), 50);
  assert.equal(aggregateAccuracy(ref.rows.slice(0, 1), "black"), null);
});

test("short mates outweigh small conversion losses, but alternate forced wins count", () => {
  for (const sign of [1, -1]) {
    const win = { mate: 3 * sign },
      ordinary = { mate: null };
    assert.equal(mateEvent(win, ordinary, sign, false), "missed");
    assert.equal(mateEvent(win, { mate: sign * 4 }, sign, false), undefined);
    assert.equal(mateEvent(win, { mate: 0 }, sign, false), undefined);
    assert.equal(mateEvent(ordinary, win, -sign, false), "allowed");
    assert.equal(mateEvent(win, ordinary, sign, true), undefined);
  }
});
test("rating affects conversion and accuracy while bar stays symmetric", () => {
  assert.ok(chance(500, 428) < chance(500, 2000));
  assert.equal(chance(0, 428), 50);
  assert.equal(chance(500, 428) + chance(-500, 428), 100);
  const score = (r) =>
    gameAccuracy(
      [
        {
          color: "black",
          before: -10000,
          after: -834,
          san: "Rd1",
          best: { san: "b5" },
        },
      ],
      "black",
      r,
    );
  assert.ok(score(428) < score(2000));
  assert.equal(barPower(0), 0);
  assert.equal(barPower(834), -barPower(-834));
  assert.ok(barPower(834) < barPower(1030) && barPower(1030) < 1);
  assert.equal(barPower(-10000), -1);
});
test("material accounting includes the recapture", () => {
  const b = new Chess();
  b.move("e4");
  b.move("d5");
  assert.equal(
    materialGain(b.fen(), { pv: ["e4d5", "d8d5", "b1c3", "d5d8"] }),
    0,
  );
  assert.equal(
    materialGain("4k3/8/8/8/8/8/q7/R3K3 w - - 0 1", { pv: ["a1a2", "e8d7"] }),
    9,
  );
});
test("tactical and outcome context distinguish misses from blunders", () => {
  assert.equal(contextualGrade("Good", 100, 96, "missed", false), "Miss");
  assert.equal(contextualGrade("Good", 5, 0, "allowed", false), "Mistake");
  assert.equal(contextualGrade("Good", 50, 0, "allowed", false), "Blunder");
  assert.equal(contextualGrade("Inaccuracy", 61, 53, undefined, true), "Miss");
  assert.equal(contextualGrade("Blunder", 61, 8, undefined, true), "Blunder");
  assert.match(outcomeChange(49, 12), /roughly level/);
  assert.match(outcomeChange(87, 45), /winning advantage/);
});
test("the review describes concrete forks and exchanges", () => {
  const b = new Chess("4k3/7r/8/8/4N3/8/8/4K3 w - - 0 1");
  const m = b.move("Nf6+");
  assert.match(
    explain(b, m, { uci: m.lan }, { mate: null }, "Best", 0),
    /forks the king on e8 and the rook on h7/,
  );
  const c = new Chess();
  for (const s of ["e4", "d5", "exd5"]) c.move(s);
  const take = c.move("Qxd5");
  assert.match(
    explain(c, take, { uci: take.lan }, { mate: null }, "Best", 0),
    /recaptures the pawn on d5/,
  );
});

// Independent proof for the public game's reference label. Check every legal
// defense, including replies omitted from Stockfish's principal variation.
test("191378878720: b5 forces mate against all defenses", () => {
  const b = new Chess();
  const moves = readFileSync(
    new URL("game-191378878720.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(" ");
  for (const san of moves.slice(0, 63)) b.move(san);
  assert.equal(
    b.fen(),
    "3r4/pp3p1k/5p1p/2p5/1P2p3/P1K1P2P/3r1P1P/R7 b - - 2 32",
  );
  b.move("b5");
  const defenses = b.moves();
  assert.equal(defenses.length, 14);
  for (const defense of defenses) {
    b.move(defense);
    if (defense === "bxc5") {
      assert.ok(!b.moves().some((m) => m.endsWith("#")));
      b.move("a5");
      const replies = b.moves();
      assert.ok(replies.length);
      for (const reply of replies) {
        b.move(reply);
        assert.ok(b.moves().includes("R8d3#"), reply);
        b.undo();
      }
      b.undo();
    } else assert.ok(b.moves().includes("R8d3#"), defense);
    b.undo();
  }
});

test("rating softens difficult conversions without hiding forced defeats", () => {
  const position = {
    rating: 650,
    expected: 51,
    played: 12,
    difficult: true,
    directLoss: false,
    mate: false,
  };
  const assess = (changes) =>
    classify(practicalLoss({ ...position, ...changes }));
  assert.equal(assess({}), "Mistake");
  assert.equal(assess({ rating: 2000 }), "Blunder");
  assert.equal(assess({ rating: 0 }), "Blunder");
  assert.equal(assess({ directLoss: true }), "Blunder");
  assert.equal(assess({ difficult: false }), "Blunder");
  assert.equal(assess({ mate: true }), "Blunder");
  assert.equal(assess({ expected: 81, played: 19 }), "Blunder");
  assert.equal(assess({ expected: 19, played: 3 }), "Inaccuracy");
  assert.equal(assess({ expected: 98, played: 81 }), "Inaccuracy");
  for (const rating of [500, 1200, 2100]) {
    let previous = 0;
    for (let loss = 0; loss <= 51; loss++) {
      const result = practicalLoss({ ...position, rating, played: 51 - loss });
      assert.ok(result >= previous && result <= loss);
      previous = result;
    }
  }
});
test("an undefended queen is different from an equal exchange", () => {
  const b = new Chess();
  for (const san of ["e4", "e5", "Qh5", "Nc6"]) b.move(san);
  assert.equal(directLoss(b.move("Qxh7"), { uci: "h8h7" }), true);
  const game = new Chess();
  for (const san of ["e4", "e5", "Nf3", "Nc6", "Bb5"]) game.move(san);
  assert.equal(directLoss(game.move("a6"), { uci: "b5c6" }), false);
});
test("an opportunity can survive an exchange but not an unrelated position", () => {
  const rows = [
    { san: "Bd3", loss: 14, after: -365 },
    { san: "Nxd3", loss: 0, after: -363 },
    { san: "Qxd3", loss: 0, after: -358 },
  ];
  assert.equal(continuation(rows, { color: "b" }), "Bd3");
  assert.equal(continuation(rows, { color: "w" }), undefined);
  assert.equal(continuation(rows.slice(1), { color: "b" }), undefined);
  rows[1].after = -30;
  assert.equal(continuation(rows, { color: "b" }), undefined);
  rows[1].after = -360;
  rows[2].san = "Qxd5";
  assert.equal(continuation(rows, { color: "b" }), undefined);
});
test("confidence measures both depth and repeatability", () => {
  assert.equal(confidence(24, 25, { depth: 20 }, { depth: 21 }, 21), "High");
  assert.equal(
    confidence(22, 28, { depth: 20 }, { depth: 21 }, 21),
    "Moderate",
  );
  assert.equal(confidence(15, 27, { depth: 20 }, { depth: 21 }, 21), "Limited");
  assert.equal(confidence(24, 25, { depth: 12 }, { depth: 21 }, 21), "Limited");
});
test("Tricky requires a new fork and a narrow response", () => {
  const b = new Chess("4k3/7r/8/8/4N3/8/8/4K3 w - - 0 1");
  const m = b.move("Nf6+");
  const only = narrowChoice([{ cp: 55 }, { cp: 35 }], (x) => x);
  assert.equal(trickyFork(m, b, { uci: "e4c5" }, only), true);
  assert.equal(trickyFork(m, b, { uci: "e4c5" }, false), false);
  assert.equal(trickyFork(m, b, { uci: "e4f6" }, true), false);
});

test("the king attack explains the conversion even with the higher reported evaluation", () => {
  const b = new Chess();
  const moves = readFileSync(
    new URL("game-191379266546.txt", import.meta.url),
    "utf8",
  )
    .trim()
    .split(" ");
  const line = (fen, sans, cp) => {
    const c = new Chess(fen),
      pv = sans.map((san) => c.move(san).lan);
    return { san: sans[0], uci: pv[0], pv, cp, mate: null };
  };
  for (const san of moves.slice(0, 26)) b.move(san);
  const bd3 = b.move("Bd3");
  const top = line(bd3.before, ["b4"], 7);
  const attack = line(b.fen(), ["Nxd3", "Qxd3", "Bxf3", "gxf3", "Qh4"], -378);
  assert.equal(directLoss(bd3, attack), false);
  assert.match(
    explain(b, bd3, top, attack, "Mistake", 25),
    /g2 pawn.*queen to h4/,
  );
  const transposed = line(
    b.fen(),
    ["Bxf3", "gxf3", "Nxd3", "Qxd3", "Qh4"],
    -378,
  );
  assert.match(
    explain(b, bd3, top, transposed, "Mistake", 25),
    /g2 pawn.*queen to h4/,
  );
  for (const san of moves.slice(27, 39)) b.move(san);
  const f5 = b.move("f5");
  const defense = line(f5.before, ["g6"], -5);
  const check = line(b.fen(), ["Rxg7+", "Kh8", "Rg5", "Rg8"], 740);
  assert.equal(directLoss(f5, check), false);
  const loss = practicalLoss({
    rating: 644,
    expected: chance(-defense.cp, 644),
    played: chance(-check.cp, 644),
    difficult: true,
    directLoss: false,
    mate: false,
  });
  assert.equal(classify(loss), "Mistake");
  assert.match(
    explain(b, f5, defense, check, "Mistake", 39),
    /bishop on h6 guards g7/,
  );
});

test("accuracy is invariant to every label and classification penalty", () => {
  const game = { wr: 652, br: 644 };
  const data = [
    {
      color: "white",
      before: 5,
      after: -365,
      san: "Bd3",
      best: { san: "b4" },
      grade: "Mistake",
      loss: 14,
    },
    {
      color: "black",
      before: -365,
      after: -359,
      san: "Nxd3",
      best: { san: "Nxd3" },
      grade: "Best",
      loss: 0,
    },
  ];
  const baseline = scoreGame(data, game);
  assert.equal(baseline.black, 100);
  assert.ok(baseline.white < 50);
  const relabeled = data.map((row) => ({
    ...row,
    grade: "Book",
    loss: 0,
    confidence: "Limited",
  }));
  assert.deepEqual(scoreGame(relabeled, game), baseline);
  assert.deepEqual(
    scoreGame(
      data.map((row) => ({ ...row, loss: 100, grade: "Blunder" })),
      game,
    ),
    baseline,
  );
  assert.equal(gameAccuracy([], "white"), null);
  assert.equal(gameAccuracy(data.slice(0, 1), "black"), null);
  assert.equal(gameAccuracy([{ ...data[0], after: 50 }], "white"), 100);
  assert.equal(
    gameAccuracy([{ ...data[0], after: -50 }], "white") > baseline.white,
    true,
  );
});
