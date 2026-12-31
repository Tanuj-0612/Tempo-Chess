import type { Game } from "./model";
import {
  archiveMonth,
  mergeMonth,
  pgnRecords,
  type RecordGame,
} from "./hybrid";

export async function getArchive<T>(
  path: string,
  signal: AbortSignal,
): Promise<T> {
  const index = path.endsWith("/archives");
  let incomplete = false;
  for (const delay of [0, 1000, 3000]) {
    if (delay) await new Promise((r) => setTimeout(r, delay));
    signal.throwIfAborted();
    let response: Response;
    try {
      response = await fetch("https://api.chess.com/pub/player/" + path, {
        cache: delay ? "reload" : "no-cache",
        signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
      });
      if (response.ok) {
        // Reading the body can fail even after the server sent a 200 status.
        incomplete = true;
        const data = await response.json();
        if (
          index
            ? Array.isArray(data?.archives) &&
              data.archives.every(
                (url: unknown) =>
                  typeof url === "string" && /\/\d{4}\/\d{2}$/.test(url),
              )
            : Array.isArray(data?.games) &&
              data.games.every(
                (g: { end_time: number; url: string }) =>
                  typeof g?.url === "string" && Number.isFinite(g.end_time),
              )
        ) {
          return data;
        }
        continue;
      }
    } catch {
      signal.throwIfAborted();
      continue;
    }
    if (response.status === 404)
      throw Error("No archive found. Check the Chess.com username.");
    if (response.status === 429)
      throw Error("Chess.com is busy. Wait a minute and refresh.");
    if (response.status === 403) {
      incomplete = false;
      break;
    }
  }
  if (incomplete) {
    const label = index
      ? "the list of game archives"
      : "games for " + path.slice(-7);
    throw Error(
      "Chess.com returned incomplete data for " +
        label +
        ". Please retry in a moment.",
    );
  }
  throw Error(
    "Chess.com did not allow the request or is unreachable. Check your connection and retry.",
  );
}
export async function download(
  user: string,
  days: number,
  existing: Game[],
  signal: AbortSignal,
  progress: (games: Game[], label: string) => void,
  lastSync = 0,
) {
  if (!/^[a-z0-9_-]{1,50}$/.test(user))
    throw Error("Enter a Chess.com username.");
  const cutoff = days ? Date.now() / 1000 - days * 86400 : 0;
  const prefix = user + "/games/";
  const { archives } = await getArchive<{ archives: string[] }>(
    prefix + "archives",
    signal,
  );
  // Automatic sync revisits the last synced month (including a month boundary).
  // A manual refresh always checks the full selected date range.
  const month = archiveMonth(Math.max(cutoff, lastSync - 86400));
  const current = archiveMonth(Date.now() / 1000);
  const listed = new Set(archives.map((a) => a.slice(-7)));
  // The index can lag the first game of a new month. Revisit pending
  // games across month boundaries until JSON supplies the final metadata.
  const months = new Set([...listed].filter((m) => m >= month));
  months.add(current);
  const byId = new Map<string, Game>();
  const byMonth = new Map<string, Game[]>();
  for (const game of existing) {
    if (game.time < cutoff) continue;
    byId.set(game.id, game);
    const key = archiveMonth(game.time);
    if (game.pending && listed.has(key)) months.add(key);
    const group = byMonth.get(key) ?? [];
    group.push(game);
    byMonth.set(key, group);
  }
  const worker = new Worker(new URL("./archive.worker.ts", import.meta.url), {
    type: "module",
  });
  let skipped = 0,
    last = 0;
  try {
    for (const [i, key] of [...months].sort().reverse().entries()) {
      const label = "Importing " + key + " · " + (i + 1) + " of " + months.size;
      progress([...byId.values()], label);
      const { games } = listed.has(key)
        ? await getArchive<{ games: RecordGame[] }>(prefix + key, signal)
        : { games: [] };
      let pgn = "";
      if (key === current) {
        try {
          const response = await fetch(
            "https://api.chess.com/pub/player/" + prefix + key + "/pgn",
            {
              cache: "no-store",
              signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
            },
          );
          if (response.ok) pgn = await response.text();
        } catch {
          // Optional feed. Keep JSON games available during an outage.
          signal.throwIfAborted();
        }
      }
      const rows = mergeMonth(
        byMonth.get(key) ?? [],
        games,
        pgnRecords(pgn, user, cutoff),
        cutoff,
      );
      if (!rows.length) continue;
      signal.throwIfAborted();
      await new Promise<void>((resolve, reject) => {
        const abort = () => reject(signal.reason);
        signal.addEventListener("abort", abort, { once: true });
        worker.onerror = () =>
          reject(Error("Game reader failed to start. Refresh and retry."));
        worker.onmessage = ({ data }) => {
          if (data.error) {
            reject(Error(data.error));
            return;
          }
          for (const game of data.batch) {
            // Do not overwrite playable PGN moves with an incomplete JSON record.
            if (game.issue && byId.get(game.id)?.pending) continue;
            byId.set(game.id, game);
          }
          if (Date.now() - last > 400 || data.done) {
            progress([...byId.values()], label);
            last = Date.now();
          }
          if (data.done) {
            skipped += data.skipped;
            signal.removeEventListener("abort", abort);
            resolve();
          }
        };
        worker.postMessage({ user, rows, base: document.baseURI });
      });
    }
  } finally {
    worker.terminate();
  }
  if (skipped) throw Error("Skipped " + skipped + " incomplete records.");
  return [...byId.values()];
}
