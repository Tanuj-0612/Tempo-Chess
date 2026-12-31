import { Chess } from "chess.js";
import { useSyncExternalStore } from "react";
import type { Line } from "./model";

export type Build = "Lite" | "Full";
export type Preference = Build | "Auto";
const device = navigator as Navigator & {
  deviceMemory?: number;
  connection?: {
    saveData?: boolean;
    effectiveType?: string;
    downlink?: number;
  };
};
const connection = device.connection;
const constrained =
  connection?.saveData ||
  (connection?.downlink ?? 10) < 4 ||
  /2g|3g/.test(connection?.effectiveType ?? "") ||
  (device.deviceMemory ?? 8) < 8 ||
  /Android|iPhone|iPad|Mobile/i.test(device.userAgent);
export const automatic: Build =
  !constrained &&
  device.hardwareConcurrency >= 8 &&
  (device.deviceMemory || device.platform.startsWith("Mac"))
    ? "Full"
    : "Lite";
export const budget =
  device.hardwareConcurrency <= 4 || (device.deviceMemory ?? 8) <= 2
    ? 550
    : constrained
      ? 300
      : 165;
let preference: Preference = "Auto";
try {
  const saved = localStorage.getItem("tempo.engine");
  if (saved === "Lite" || saved === "Full") preference = saved;
} catch {}
const listeners = new Set<() => void>();
let fallback = false;
function notify() {
  listeners.forEach((f) => f());
}
export const build = (): Build =>
  fallback ? "Lite" : preference === "Auto" ? automatic : preference;
export function useEngine() {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => preference + build() + fallback,
  );
  return { preference, build: build(), fallback };
}
export function chooseEngine(next: Preference) {
  if (next === preference && !fallback) return;
  const previous = build();
  preference = next;
  fallback = false;
  try {
    localStorage.setItem("tempo.engine", next);
  } catch {}
  if (previous !== build())
    dispose(new Error("Engine changed. Restart the search."));
  notify();
}

let worker: Worker | undefined, ready: Promise<void> | undefined;
let rejectActive: ((error: Error) => void) | undefined;
function dispose(error: Error) {
  worker?.terminate();
  worker = undefined;
  ready = undefined;
  rejectActive?.(error);
  rejectActive = undefined;
}
async function start() {
  const name =
    build() === "Lite" ? "stockfish-19-lite-single" : "stockfish-19-single";
  performance.mark("engine-start");
  const w = new Worker(new URL("generated/" + name + ".js", document.baseURI));
  worker = w;
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (worker === w) dispose(new Error("Stockfish download timed out."));
    }, 120000);
    rejectActive = (e) => {
      clearTimeout(timer);
      reject(e);
    };
    w.onerror = () => {
      if (worker === w)
        dispose(
          new Error(
            "Stockfish could not load. Check your connection and retry.",
          ),
        );
    };
    w.onmessage = ({ data }) => {
      if (worker !== w) return;
      if (data === "uciok") {
        w.postMessage("setoption name Hash value 16");
        w.postMessage("isready");
      }
      if (data === "readyok") {
        performance.measure("engine-ready", "engine-start");
        clearTimeout(timer);
        rejectActive = undefined;
        resolve();
      }
    };
    w.postMessage("uci");
  });
}
export async function initialize(): Promise<void> {
  if (ready) return ready;
  const selected = build();
  ready = start().catch((err) => {
    if (selected === "Full" && build() === "Full" && !worker) {
      ready = undefined;
      fallback = true;
      notify();
      return initialize();
    }
    if (!worker) ready = undefined;
    throw err;
  });
  return ready;
}

export function uci(s: string) {
  return { from: s.slice(0, 2), to: s.slice(2, 4), promotion: s[4] };
}
function parseLine(fen: string, info: string): Line {
  const [, type, n] = info.match(/score (cp|mate) (-?\d+)/)!;
  const b = new Chess(fen);
  const score = Number(n) * (b.turn() === "w" ? 1 : -1);
  const mate = type === "mate" ? score : null;
  const pv = info.split(" pv ")[1].trim().split(/\s+/).slice(0, 10);
  const san: string[] = [];
  let text = "";
  for (const token of pv) {
    const prefix =
      b.turn() === "w"
        ? b.moveNumber() + ". "
        : san.length
          ? ""
          : b.moveNumber() + "... ";
    const m = b.move(uci(token));
    text += prefix + m.san + " ";
    san.push(m.san);
  }
  return {
    cp: mate === null ? score : Math.sign(score) * 10000,
    mate,
    uci: pv[0],
    san: san[0],
    text: text.trim(),
    pv,
    depth: Number(info.match(/depth (\d+)/)?.[1]),
  };
}

type Request = {
  board: Chess;
  depth: number;
  ms: number;
  count: number;
  only?: string;
  signal: AbortSignal;
};
// A single engine keeps memory use bounded. Every go drains through bestmove
// before the next position, including after a cancelled search.
let tail: Promise<unknown> = Promise.resolve();
export function search(req: Request) {
  const selected = build();
  const pending = tail.then(async () => {
    const { board, signal, depth, ms, only, count } = req;
    signal.throwIfAborted();
    if (
      board.isCheckmate() ||
      board.isStalemate() ||
      board.isInsufficientMaterial()
    ) {
      const mate = board.isCheckmate();
      return [
        {
          cp: mate ? (board.turn() === "w" ? -10000 : 10000) : 0,
          mate: mate ? 0 : null,
          uci: "",
          san: "",
          text: "",
          pv: [],
          depth: 0,
        },
      ];
    }
    await initialize();
    signal.throwIfAborted();
    if (build() !== selected && !fallback)
      throw Error("Engine changed. Retry the search.");
    const w = worker!;
    const fen = board.fen();
    return new Promise<Line[]>((resolve, reject) => {
      const infos = new Map<number, string>();
      const stop = () => w.postMessage("stop");
      const timeout = setTimeout(
        () => dispose(new Error("Stockfish stopped responding.")),
        ms + 10000,
      );
      const cleanup = () => {
        clearTimeout(timeout);
        signal.removeEventListener("abort", stop);
        rejectActive = undefined;
        w.onmessage = null;
      };
      rejectActive = (e) => {
        cleanup();
        reject(e);
      };
      signal.addEventListener("abort", stop, { once: true });
      w.onmessage = ({ data }) => {
        if (typeof data !== "string") return;
        if (
          data.startsWith("info depth") &&
          data.includes(" pv ") &&
          data.includes(" score ")
        ) {
          infos.set(Number(data.match(/multipv (\d+)/)?.[1] ?? 1), data);
        }
        if (!data.startsWith("bestmove")) return;
        cleanup();
        try {
          signal.throwIfAborted();
          if (!infos.size)
            throw Error("Engine returned no evaluation. Please retry.");
          const lines = [...infos.values()].map((info) => parseLine(fen, info));
          resolve(
            lines.filter(
              (l, i) => lines.findIndex((v) => v.uci === l.uci) === i,
            ),
          );
        } catch (e) {
          reject(e);
        }
      };
      w.postMessage("setoption name MultiPV value " + count);
      const history = board.history({ verbose: true });
      w.postMessage(
        "position fen " +
          (history[0]?.before ?? fen) +
          (history.length
            ? " moves " + history.map((m) => m.lan).join(" ")
            : ""),
      );
      w.postMessage(
        "go depth " +
          depth +
          " movetime " +
          ms +
          (only ? " searchmoves " + only : ""),
      );
    });
  });
  tail = pending.catch(() => {});
  return pending;
}
export function analyze(
  start: string,
  moves: string[],
  signal: AbortSignal,
  count = 3,
) {
  const board = new Chess(start);
  for (const move of moves) board.move(move);
  return search({ board, signal, count, depth: 15, ms: budget * 3 });
}
