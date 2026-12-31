import assert from "node:assert/strict";
import test from "node:test";
import { mergeMonth, pgnRecords } from "../src/hybrid.ts";

const pgn = `[Event "Live Chess"]
[White "Guest"]
[Black "Tempo"]
[WhiteElo "675"]
[BlackElo "670"]
[Result "0-1"]
[TimeControl "300+2"]
[Termination "Tempo won by checkmate"]
[EndDate "2026.12.31"]
[EndTime "13:59:09"]
[Link "https://www.chess.com/game/live/new-uuid"]

1. f3 e5 2. g4 Qh4# 0-1`;
const [fresh] = pgnRecords(pgn, "tempo", 0);
const url = "https://www.chess.com/game/live/123";
const json = {
  ...fresh,
  pending: undefined,
  url,
  uuid: "new-uuid",
  rated: true,
};
const pending = {
  id: fresh.url,
  pending: true,
  white: "Guest",
  black: "Tempo",
  time: fresh.end_time,
};

test("PGN imports only completed games for this player within the selected time range", () => {
  assert.equal(fresh.end_time, Date.parse("2026-12-31T13:59:09Z") / 1000);
  assert.equal(fresh.time_class, "blitz");
  assert.equal(fresh.black.result, "win");
  assert.equal(fresh.rated, null);
  const text = [
    pgn.replace("Tempo", "Other"),
    pgn.slice(0, -3),
    pgn.replaceAll("\n", "\r\n"),
  ].join("\n\n");
  assert.equal([...pgnRecords(text, "tempo", fresh.end_time)].length, 1);
  assert.deepEqual([...pgnRecords(pgn, "tempo", fresh.end_time + 1)], []);
  assert.deepEqual([...pgnRecords("<html>blocked</html>", "tempo", 0)], []);
});

test("UUID matches even with different timestamps, while a rematch remains a separate game", () => {
  const rematch = {
    ...fresh,
    url: fresh.url + "2",
    end_time: fresh.end_time + 60,
  };
  const corrected = { ...json, pgn: "", end_time: json.end_time + 1 };
  const first = mergeMonth(
    [],
    [corrected, corrected],
    [fresh, rematch, rematch],
    0,
  );
  assert.deepEqual(
    first.map((r) => r.url),
    [rematch.url, url],
  );
  const updated = mergeMonth([pending], [corrected], [fresh], 0);
  assert.equal(updated.length, 1);
  assert.equal(updated[0].localId, pending.id);
  assert.deepEqual(
    mergeMonth(
      [{ ...pending, pending: undefined, archiveUrl: url }],
      [corrected],
      [fresh],
      0,
    ),
    [],
  );
});

test("JSON Link or exact player and end-time match can reconcile records without a UUID field", () => {
  for (const row of [
    { ...json, uuid: undefined, end_time: json.end_time + 1 },
    { ...json, uuid: undefined, pgn: "" },
  ]) {
    const merged = mergeMonth([pending], [row], [fresh], 0);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].localId, pending.id);
    assert.equal(merged[0].rated, true);
  }
});
