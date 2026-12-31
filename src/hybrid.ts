import type { Game } from "./model";

type Player = { username: string; rating: number; result: string };
export type RecordGame = {
  white: Player;
  black: Player;
  url: string;
  uuid?: string;
  pgn: string;
  rules: string;
  end_time: number;
  time_class: string;
  time_control: string;
  rated: boolean | null;
  pending?: boolean;
  localId?: string;
};

export const archiveMonth = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 7).replace("-", "/");

function timeClass(control: string) {
  if (control.includes("/")) return "daily";
  const [base, increment = 0] = control.split("+").map(Number);
  const seconds = base + 40 * increment;
  return seconds < 180 ? "bullet" : seconds < 600 ? "blitz" : "rapid";
}

// Read only headers here. The archive worker replays new games with chess.js.
export function* pgnRecords(text: string, user: string, cutoff: number) {
  for (const pgn of text.trim().split(/(?=^\[Event ")/m)) {
    const headers = pgn.split(/\r?\n\s*\r?\n/, 1)[0];
    const h: Record<string, string> = Object.fromEntries(
      Array.from(headers.matchAll(/^\[(\w+) "([^"\n]*)"\]/gm), (m) => [
        m[1],
        m[2],
      ]),
    );
    if (
      !h.White ||
      !h.Black ||
      ![h.White, h.Black].some((n) => n.toLowerCase() === user) ||
      !/^https:\/\/(?:www\.)?chess\.com\/game\/(?:live|daily)\/[\w-]+\/?$/i.test(
        h.Link,
      ) ||
      !["1-0", "0-1", "1/2-1/2"].includes(h.Result) ||
      !pgn.trimEnd().endsWith(h.Result) ||
      (h.Variant && h.Variant !== "Standard") ||
      !/^\d+([+/]\d+)?$/.test(h.TimeControl)
    )
      continue;
    const date = h.EndDate || h.UTCDate || h.Date;
    const time =
      Date.parse(date?.replaceAll(".", "-") + "T" + h.EndTime + "Z") / 1000;
    if (!Number.isFinite(time) || time < cutoff) continue;
    const reason =
      h.Result === "1/2-1/2"
        ? "Draw"
        : h.Termination?.replace(/^.*? won (?:by |- )?/i, "") || "Completed";
    yield {
      url: h.Link,
      pgn,
      rules: "chess",
      end_time: time,
      pending: true,
      white: {
        username: h.White,
        rating: Number(h.WhiteElo) || 0,
        result: h.Result === "1-0" ? "win" : reason,
      },
      black: {
        username: h.Black,
        rating: Number(h.BlackElo) || 0,
        result: h.Result === "0-1" ? "win" : reason,
      },
      time_class: timeClass(h.TimeControl),
      time_control: h.TimeControl,
      rated: null,
    } satisfies RecordGame;
  }
}

const linkId = (url: string) =>
  url.replace(/\/$/, "").split("/").at(-1)!.toLowerCase();
const fixture = (white: string, black: string, time: number) =>
  JSON.stringify([white.toLowerCase(), black.toLowerCase(), time]);

// JSON links use numeric IDs. PGN links typically carry the same game's UUID.
// For older records with no UUID, require both players in order and the exact end second.
export function mergeMonth(
  existing: Game[],
  json: RecordGame[],
  extras: Iterable<RecordGame>,
  cutoff: number,
) {
  const known = new Map<string, Game>();
  const pending = new Map<string, Game>();
  const covered = new Set<string>();
  for (const game of existing) {
    known.set(linkId(game.archiveUrl || game.id), game);
    known.set(linkId(game.id), game);
    const key = fixture(game.white, game.black, game.time);
    covered.add(key);
    if (game.pending) pending.set(key, game);
  }
  const rows: RecordGame[] = [];
  const ids = new Set<string>();
  for (const row of json) {
    if (row.end_time < cutoff || !row.white?.username || !row.black?.username)
      continue;
    const key = fixture(row.white.username, row.black.username, row.end_time);
    const aliases = [
      linkId(row.url),
      row.uuid?.toLowerCase(),
      row.pgn?.match(/^\[Link "([^"]+)"\]/m)?.[1],
    ]
      .filter((v): v is string => !!v)
      .map(linkId);
    if (aliases.some((id) => ids.has(id))) continue;
    aliases.forEach((id) => ids.add(id));
    covered.add(key);
    const prior =
      aliases.map((id) => known.get(id)).find(Boolean) ?? pending.get(key);
    if (prior && !prior.pending && !prior.issue) continue;
    // Keep the key used by cached reviews when replacing provisional metadata.
    rows.push(prior ? { ...row, localId: prior.id } : row);
  }
  for (const row of extras) {
    const id = linkId(row.url);
    const key = fixture(row.white.username, row.black.username, row.end_time);
    if (known.has(id) || ids.has(id) || covered.has(key)) continue;
    ids.add(id);
    covered.add(key);
    rows.push(row);
  }
  return rows.sort((a, b) => b.end_time - a.end_time);
}
