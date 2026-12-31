import { Chess } from "chess.js";
import { describe, loadCatalog, setAssetBase } from "./catalog";
import type { Game } from "./model";

type Player = { username: string; rating: number; result: string };
type RecordGame = {
  white: Player;
  black: Player;
  url: string;
  pgn: string;
  rules: string;
  end_time: number;
  time_class: string;
  time_control: string;
  rated: boolean;
};
const reasons: Record<string, string> = {
  checkmated: "Checkmate",
  timeout: "Timeout",
  resigned: "Resignation",
  stalemate: "Stalemate",
  repetition: "Repetition",
  agreed: "Agreement",
  insufficient: "Insufficient material",
  timevsinsufficient: "Time vs. insufficient material",
  "50move": "50-move rule",
  abandoned: "Abandonment",
};
function parse(raw: RecordGame, user: string): Game {
  const color = raw.white.username.toLowerCase() === user ? "white" : "black";
  if (raw[color].username.toLowerCase() !== user)
    throw Error("Player mismatch");
  const us = raw[color],
    them = raw[color === "white" ? "black" : "white"];
  const result =
    us.result === "win" ? "Win" : them.result === "win" ? "Loss" : "Draw";
  const reason = result === "Win" ? them.result : us.result;
  const game: Game = {
    id: raw.url,
    time: raw.end_time,
    white: raw.white.username,
    black: raw.black.username,
    wr: raw.white.rating,
    br: raw.black.rating,
    color,
    result,
    reason: reasons[reason] ?? reason,
    speed: raw.time_class.charAt(0).toUpperCase() + raw.time_class.slice(1),
    clock: raw.time_control,
    rated: raw.rated,
    opening: "Unclassified",
    moves: [],
    final: "",
    start: "",
    last: "",
    count: 0,
    eco: "",
  };
  if (raw.rules !== "chess")
    return { ...game, opening: raw.rules, issue: "Unsupported variant" };
  try {
    const b = new Chess();
    b.loadPgn(raw.pgn);
    return { ...game, ...describe(b) };
  } catch {
    return { ...game, issue: "Move record unavailable" };
  }
}
self.onmessage = async ({
  data,
}: {
  data: { rows: RecordGame[]; user: string; base: string };
}) => {
  try {
    setAssetBase(data.base);
    await loadCatalog();
    let skipped = 0,
      batch: Game[] = [];
    for (const row of data.rows) {
      try {
        batch.push(parse(row, data.user));
      } catch {
        skipped++;
      }
      if (batch.length === 50) {
        self.postMessage({ batch });
        batch = [];
      }
    }
    self.postMessage({ batch, done: true, skipped });
  } catch (e) {
    self.postMessage({ error: (e as Error).message });
  }
};
