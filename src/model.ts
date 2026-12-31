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
  rated: boolean | null;
  pending?: boolean;
  archiveUrl?: string;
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
  confidence?: "High" | "Moderate" | "Limited";
  replyDepth: number;
};
export const sample = "@sample";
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
export const times = (n: number) =>
  new Date(n * 1000).toLocaleTimeString("en-US", {
    hour: "numeric",
    minute: "2-digit",
  });
export const date = (n: number) =>
  new Date(n * 1000).toLocaleDateString("sv-SE");
