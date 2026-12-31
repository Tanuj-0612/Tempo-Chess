import type { Drill, Game } from "./model";
import type { Entry } from "./training";
import { Chess, DEFAULT_POSITION } from "chess.js";

let assetBase = globalThis.document?.baseURI;
export function setAssetBase(url: string) {
  assetBase = url;
}
export async function asset<T>(name: string): Promise<T> {
  const url = new URL("generated/" + name + ".json", assetBase);
  for (const cache of ["default", "reload"] as const) {
    try {
      const r = await fetch(url, { cache });
      if (r.ok) return await r.json();
    } catch {
      // Retry incomplete downloads without reusing the cached file.
    }
  }
  throw Error(
    "Tempo could not load the " +
      name +
      " data. Refresh the page and try again.",
  );
}
type Info = { line?: number; replies?: Record<string, [number, number]> };
type Opening = Entry & { length: number };
let pending: Promise<void> | undefined;
let lines: Opening[], positions: Record<string, Info>;
export function loadCatalog() {
  return (pending ??= Promise.all([
    asset<Opening[]>("openings"),
    asset<Record<string, Info>>("positions"),
  ])
    .then(([l, p]) => {
      lines = l;
      positions = p;
    })
    .catch((e) => {
      pending = undefined;
      throw e;
    }));
}
export async function openings() {
  await loadCatalog();
  return lines;
}
export const key = (fen: string) => fen.split(" ").slice(0, 4).join(" ");
const initial = key(DEFAULT_POSITION);
export function booked(fen: string) {
  const pos = key(fen);
  return pos !== initial && !!positions[pos];
}
export function exercise(
  fen: string,
  ply: number,
  played: string,
  best?: string,
): Drill {
  const options = positions[key(fen)]?.replies ?? {};
  const choice = best
    ? options[best]
    : Object.values(options).sort(
        (a, b) => lines[a[0]].length - lines[b[0]].length,
      )[0];
  return {
    ply,
    played,
    line: choice ? lines[choice[0]].id : null,
    index: choice?.[1] ?? null,
  };
}
export function describe(b: Chess) {
  const history = b.history({ verbose: true }),
    last = history.at(-1);
  if (!last) throw Error("Empty game");
  let entry: Opening | undefined,
    departure: Drill | null = null;
  for (const [i, m] of history.slice(0, 50).entries()) {
    const info = positions[key(m.after)];
    if (info?.line !== undefined) entry = lines[info.line];
    if (booked(m.after)) departure = null;
    else if (booked(m.before)) departure = exercise(m.before, i, m.san);
  }
  return {
    start: history[0].before,
    moves: history.map((m) => m.san),
    final: b.fen(),
    last: last.lan,
    count: b.moveNumber() - Number(b.turn() === "w"),
    opening: entry?.name ?? "Unclassified",
    eco: entry?.eco ?? "",
    training: { line: entry?.id ?? null, departure },
  };
}
export async function samples() {
  await loadCatalog();
  const rows = await asset<
    (Omit<Game, keyof ReturnType<typeof describe> | "id" | "time"> & {
      moves: string;
      age: number;
    })[]
  >("samples");
  return rows.map(({ age, moves, ...row }, i) => {
    const b = new Chess();
    for (const san of moves.split(" ")) b.move(san);
    return {
      ...row,
      id: "sample-" + i,
      time: Math.floor(Date.now() / 1000) - age,
      ...describe(b),
    };
  });
}
