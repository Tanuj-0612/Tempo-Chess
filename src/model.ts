export type Color = "white" | "black";
export type Drill = {
  line: string | null;
  index: number | null;
  played: string;
  ply: number;
  grade?: string;
};
export type Game = {
  id: string;
  time: number;
  white: string;
  black: string;
  wr: number;
  br: number;
  color: Color;
  result: "Win" | "Draw" | "Loss";
  reason: string;
  speed: string;
  clock: string;
  rated: boolean;
  start: string;
  moves: string[];
  final: string;
  opening: string;
  eco: string;
  count: number;
  last: string;
  training?: { line: string | null; departure: Drill | null };
  issue?: string;
};
export type Library = {
  user: string;
  days: number;
  games: Game[];
  known: number;
  append?: boolean;
  running: boolean;
  progress: string;
  error: string;
  synced: number;
};
export type Score = Record<Color, number | null> & {
  blunders?: number;
  drill?: Drill | null;
};
export type Line = {
  cp: number;
  mate: number | null;
  uci: string;
  san: string;
  pv: string[];
  text: string;
  depth: number;
};
export type Row = {
  san: string;
  color: Color;
  grade: string;
  best: Line;
  before: number;
  after: number;
  mate: number | null;
  loss: number;
  explanation: string;
};
export type Job = {
  status: string;
  done: number;
  total: number;
  error?: string;
  result?: { rows: Row[]; accuracy: Score };
};
export const sample = "@sample";
export async function api<T>(
  path: string,
  body?: unknown,
  signal?: AbortSignal,
): Promise<T> {
  const r = await fetch("/api/" + path, {
    signal,
    ...(body === undefined
      ? {}
      : {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
  });
  const data = await r.json();
  if (!r.ok)
    throw new Error(
      typeof data.detail === "string"
        ? data.detail
        : "Could not complete request.",
    );
  return data;
}
export const clock = (s: string) => {
  const [secs, inc] = s.split("+");
  return s.includes("/")
    ? +s.split("/")[1] / 86400 + "d"
    : Number.isFinite(+secs)
      ? +secs / 60 + "+" + (inc || "0")
      : s;
};
export const opponent = (g: Game) => (g.color === "white" ? g.black : g.white);
export const family = (g: Game) => g.opening.split(":")[0];
export const query = (user: string, gid: string) =>
  new URLSearchParams({ user, gid }).toString();
export const times = (n: number) =>
  new Date(n * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const date = (n: number) =>
  new Date(n * 1000).toLocaleDateString("sv-SE");
