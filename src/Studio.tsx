import { useState, useEffect, useMemo, useRef } from "react";
import {
  ArrowLeft,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  SkipBack,
  SkipForward,
  ArrowDownUp,
  ScanEye,
  ChartNoAxesCombined,
  Undo2,
  Eye,
  RotateCcw,
  LoaderCircle,
  ArrowUpRight,
  Volume2,
  VolumeX,
} from "lucide-react";
import { MoveBadge, grades, gradeColor } from "./MoveBadge";
import { usePieceSounds } from "./usePieceSounds";
import { Chess, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import { Game, Line, Row, Color, clock } from "./model";
import { analyze, useEngine, uci } from "./engine";
import { barPower as power } from "./grading";
import { useReview } from "./useReview";

const bad = ["Miss", "Blunder", "Mistake", "Inaccuracy"];
const format = (cp: number, mate?: number | null) =>
  mate === 0
    ? "#"
    : mate
      ? (mate > 0 ? "+" : "−") + "M" + Math.abs(mate)
      : (cp > 0 ? "+" : "") + (cp / 100).toFixed(2);

function GradeBreakdown({
  rows,
  go,
}: {
  rows: Row[];
  go: (ply: number) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  return (
    <section className="grades" aria-label="Move classifications">
      <div id="gradeRows" hidden={!expanded}>
        <div className="gradeColumns" aria-hidden="true">
          <span>White</span>
          <span>Black</span>
        </div>
        {grades.map((grade) => {
          const matches = rows.filter((row) => row.grade === grade);
          const white = matches.filter((row) => row.color === "white").length;
          const black = matches.length - white;
          return (
            <button
              key={grade}
              className="gradeRow"
              aria-label={grade + ", White " + white + ", Black " + black}
              disabled={!matches.length}
              onClick={() => go(rows.indexOf(matches[0]) + 1)}
              style={{ color: gradeColor(grade) }}
            >
              <span>{grade}</span>
              <b>{white}</b>
              <MoveBadge grade={grade} />
              <b>{black}</b>
            </button>
          );
        })}
      </div>
      <button
        className="gradeToggle"
        aria-expanded={expanded}
        aria-controls="gradeRows"
        aria-label={
          expanded
            ? "Collapse move classifications"
            : "Show move classifications"
        }
        onClick={() => setExpanded(!expanded)}
      >
        {!expanded && "Show move classifications"}
        <ChevronUp size={21} />
      </button>
    </section>
  );
}
function Graph({
  rows,
  ply,
  go,
}: {
  rows: Row[];
  ply: number;
  go: (n: number) => void;
}) {
  const vals = [rows[0].before, ...rows.map((r) => r.after)];
  const path = vals
    .map((v, i) => (i * 1000) / rows.length + "," + (50 - 46 * power(v)))
    .join(" ");
  return (
    <button
      aria-label="Jump to move on evaluation graph"
      className="evalGraph"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        go(Math.round((rows.length * (e.clientX - r.x)) / r.width));
      }}
    >
      <svg viewBox="0 0 1000 100" preserveAspectRatio="none">
        <polygon fill="#cbd1e2" points={"0,100 " + path + " 1000,100"} />
        <path d="M0 50H1000" stroke="#868598" strokeDasharray="8 6" />
        <polyline
          points={path}
          fill="none"
          stroke="var(--purple)"
          strokeWidth={3}
        />
        <path
          d={"M" + (ply * 1000) / rows.length + " 0v100"}
          stroke="#8159ed"
          strokeWidth="6"
        />
      </svg>
    </button>
  );
}
function positions(start: string, moves: string[]) {
  const b = new Chess(start);
  const p = [b.fen()];
  for (const m of moves) {
    b.move(m);
    p.push(b.fen());
  }
  return p;
}
function sanLine(start: string, moves: string[]) {
  const b = new Chess(start);
  return moves.map((s) => b.move(uci(s)).san);
}

export default function Studio({
  user,
  game: g,
  initial,
  back,
}: {
  user: string;
  game: Game;
  initial: boolean;
  back: () => void;
}) {
  const original = useMemo(() => positions(g.start, g.moves), [g]);
  const { enabled, toggle, playSound } = usePieceSounds();
  const [mode, setMode] = useState(initial),
    [ply, setPly] = useState(0),
    [branch, vary] = useState<string[]>([]),
    [index, step] = useState(0);
  const [flip, rotate] = useState(g.color === "black"),
    [selected, select] = useState(""),
    [promotion, promote] = useState<string>();
  const [evaluation, setEvaluation] = useState<{
      fen: string;
      lines: Line[];
      engine: string;
    }>(),
    [error, fail] = useState(""),
    [retry, tryMove] = useState(false),
    [hint, tell] = useState(""),
    [reveal, show] = useState(false);
  const { job, run, cancel } = useReview(user, g, mode);
  const { build } = useEngine();
  const [update, restart] = useState(0);
  const [preview, previewMove] = useState(false);
  const [preparing, prepare] = useState(false);
  const showBest = () => {
    select("");
    promote(undefined);
    tell("");
    show(false);
    tryMove(true);
    prepare(true);
  };
  useEffect(() => {
    if (!preparing) return;
    const timer = setTimeout(() => {
      prepare(false);
      demonstrate();
    }, 250);
    return () => clearTimeout(timer);
  }, [preparing]);
  const current = useRef<HTMLButtonElement>(null);
  const rows = job.result?.rows;
  const target = ply ? rows?.[ply - 1] : undefined;
  // A build change can replace the active review while a preview is in flight.
  useEffect(() => {
    if (!target && retry) {
      prepare(false);
      previewMove(false);
      tryMove(false);
      tell("");
      show(false);
    }
  }, [target, retry]);
  const missedMate =
    target?.grade === "Miss" &&
    target.best.mate &&
    target.best.mate * (target.color === "white" ? 1 : -1) > 0;
  const base = retry && target ? ply - 1 : ply;
  const exploring = mode && branch.length > 0;
  const variation =
    preview && target ? [target.best.san] : branch.slice(0, index);
  useEffect(() => {
    if (!preview) return;
    const timer = setTimeout(() => {
      previewMove(false);
      tryMove(false);
      show(true);
      tell("");
    }, 1800);
    return () => clearTimeout(timer);
  }, [preview]);
  const demonstrate = () => {
    if (!target || preview) return;
    select("");
    promote(undefined);
    show(true);
    previewMove(true);
    playSound(target.best.san);
  };
  const fen = useMemo(
    () => positions(original[base], variation).at(-1)!,
    [original, base, mode, index, branch, preview, target],
  );
  const board = useMemo(() => new Chess(fen), [fen]);
  const last = useMemo(() => {
    if ((!base && !variation.length) || (retry && !preview)) return;
    const m = variation.length ? variation.at(-1) : g.moves[base - 1];
    const b = new Chess(
      variation.length
        ? positions(original[base], variation.slice(0, -1)).at(-1)!
        : original[base - 1],
    );
    return b.move(m!);
  }, [fen, base, retry]);
  const first = g.start.split(" ")[1] === "w" ? 0 : 1;
  const number = (i: number) =>
    String(+g.start.split(" ")[5] + Math.floor((i + first) / 2)) +
    ((i + first) % 2 ? "..." : ".");
  const busy = job.status === "running" || job.status === "starting";
  const canPlay = !preparing && !preview && (!mode || !!rows);
  const keys =
    rows?.flatMap((r, i) =>
      bad.includes(r.grade) ||
      ["Great", "Brilliant", "Tricky"].includes(r.grade)
        ? [i + 1]
        : [],
    ) ?? [];
  const next = keys.find((i) => i > ply) ?? keys[0];
  const go = (n: number) => {
    const destination = Math.min(g.moves.length, Math.max(0, n));
    if (destination !== ply) {
      playSound(g.moves[destination < ply ? destination : destination - 1]);
    }
    setPly(destination);
    step(0);
    vary([]);
    prepare(false);
    previewMove(false);
    tryMove(false);
    show(false);
    select("");
    tell("");
    promote(undefined);
  };
  const navigateBranch = (n: number) => {
    if (n < 0 || n > branch.length || n === index) return;
    playSound(branch[n < index ? n : n - 1]);
    promote(undefined);
    step(n);
    select("");
  };
  const moveBy = (d: number) => {
    if (branch.length) {
      navigateBranch(index + d);
      return;
    }
    go(ply + d);
  };
  const switchMode = (v: boolean) => {
    if (mode !== v) {
      go(ply);
      setMode(v);
      fail("");
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (promotion || e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowLeft") moveBy(-1);
      if (e.key === "ArrowRight") moveBy(1);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  });
  useEffect(() => {
    const el = current.current;
    const list = el?.closest(".moveList");
    if (el && list) list.scrollTop = el.offsetTop - list.clientHeight / 2;
  }, [ply, mode, job.status, index, branch]);
  useEffect(() => {
    if (mode && !exploring) return;
    let alive = true;
    const control = new AbortController();
    setEvaluation(undefined);
    fail("");
    const id = setTimeout(async () => {
      try {
        const data = await analyze(
          g.start,
          [...g.moves.slice(0, ply), ...variation],
          control.signal,
        );
        if (alive) setEvaluation({ fen, lines: data, engine: build });
      } catch (e) {
        if (alive) fail((e as Error).message);
      }
    }, 160);
    return () => {
      alive = false;
      control.abort();
      clearTimeout(id);
    };
  }, [mode, fen, update, ply, index, branch, build]);
  const play = (from: string, to: string, piece?: string) => {
    if (!canPlay) return false;
    try {
      const legal = board
        .moves({ square: from as Square, verbose: true })
        .find((m) => m.to === to);
      if (!legal) return false;
      if (legal.promotion && !piece) {
        promote(from + to);
        return false;
      }
      const m = new Chess(fen).move({ from, to, promotion: piece });
      select("");
      promote(undefined);
      if (retry && target) {
        const correct = target.best.uci === from + to + (piece || "");
        tell(
          correct
            ? "Correct! " + m.san + " is the engine’s choice."
            : m.san + " is legal. Try to find Stockfish’s first choice.",
        );
        if (correct) demonstrate();
        return correct;
      }
      if (!index && m.san === g.moves[ply]) go(ply + 1);
      else {
        playSound(m.san);
        vary([...variation, m.san]);
        step(index + 1);
      }
      return true;
    } catch {
      return false;
    }
  };
  const click = (square: string) => {
    if (!canPlay) return;
    if (selected && play(selected, square)) return;
    select(
      selected !== square && board.get(square as Square)?.color === board.turn()
        ? square
        : "",
    );
  };
  const styles: Record<string, React.CSSProperties> = {};
  // A review belongs to the recorded move, never to a hypothetical line.
  const grade = preview
    ? "Best"
    : last && !variation.length && !retry
      ? target?.grade
      : undefined;
  if (last) {
    const color = grade ? gradeColor(grade) : "#ffdd52";
    styles[last.from] = { background: color + "70" };
    styles[last.to] = { background: color + "9e" };
  }
  if (selected) {
    styles[selected] = { background: "#a29aef" };
    for (const m of board.moves({ square: selected as Square, verbose: true }))
      styles[m.to] = {
        background: "radial-gradient(circle,#30285866 20%,transparent 23%)",
      };
  }
  const lines =
    evaluation?.fen === fen && evaluation.engine === build
      ? evaluation.lines
      : [];
  const live = !mode || exploring;
  const best = live ? lines[0] : undefined;
  const score = live
    ? best?.cp
    : preview
      ? target?.best.cp
      : retry
        ? target?.before
        : (target?.after ?? rows?.[0].before);
  const mate = live
    ? best?.mate
    : preview || retry
      ? target?.best.mate
      : target?.mate;
  const player = (c: Color) => (
    <div className="row boardPlayer">
      <i className={c} />
      <b>{g[c]}</b>
      <span>{c === "white" ? g.wr : g.br}</span>
      {board.turn() === c[0] && <small>To move</small>}
    </div>
  );
  const firstMove = () => {
    if (branch.length) {
      navigateBranch(0);
    } else go(0);
  };
  const finalMove = () => {
    if (branch.length) {
      navigateBranch(branch.length);
    } else go(g.moves.length);
  };
  const list = (
    <div className="moveList gameMoves">
      {Array.from(
        { length: Math.ceil((g.moves.length + first) / 2) },
        (_, n) => {
          const w = 2 * n - first;
          const anchor = Math.min(ply, g.moves.length - 1);
          const inline = exploring && (anchor === w || anchor === w + 1);
          return (
            <div key={n}>
              <div className="gameRow">
                <small>{number(w)}</small>
                {[w, w + 1].map((i) =>
                  i < 0 || !g.moves[i] ? (
                    <span key={i} />
                  ) : (
                    <button
                      key={i}
                      ref={
                        ply === i + 1 && (!exploring || !index) ? current : null
                      }
                      className={
                        ply === i + 1 && (!exploring || !index) ? "here" : ""
                      }
                      onClick={() => go(i + 1)}
                    >
                      {g.moves[i]}
                      {rows?.[i] && <MoveBadge grade={rows[i].grade} />}
                    </button>
                  ),
                )}
              </div>
              {inline && (
                <div className="inlineLine" aria-label="Temporary variation">
                  {branch.map((san, i) => (
                    <button
                      key={i}
                      ref={index === i + 1 ? current : null}
                      className={index === i + 1 ? "here" : ""}
                      onClick={() => navigateBranch(i + 1)}
                    >
                      {(!i || (ply + first + i) % 2 === 0) && (
                        <small>{number(ply + i)}</small>
                      )}
                      {san}
                    </button>
                  ))}
                </div>
              )}
            </div>
          );
        },
      )}
    </div>
  );
  const settings = (
    <div className="reviewOptions">
      <div className="reviewModes">
        {(["Quick", "Deep"] as const).map((q) => (
          <button
            key={q}
            aria-label={q + " review"}
            aria-pressed={job.quality === q}
            onClick={() => {
              if (job.quality !== q) {
                go(ply);
                run(q);
              }
            }}
          >
            {q}
          </button>
        ))}
      </div>
      <small>
        {job.result?.build ?? build} ·{" "}
        {busy || !job.result ? job.quality : job.result.quality} ·{" "}
        {((busy ? job.elapsed : (job.result?.elapsed ?? 0)) / 1000).toFixed(1)}s
      </small>
    </div>
  );
  const progress = (
    <>
      <progress max={g.moves.length} value={job.done} />
      <p>
        {job.done} of {g.moves.length} moves analyzed
      </p>
      <button className="outline" onClick={cancel}>
        Cancel review
      </button>
    </>
  );
  const retryReview = (
    <>
      <p>{job.error || "Review cancelled."}</p>
      <button className="soft" onClick={() => run(job.quality)}>
        Retry review
      </button>
    </>
  );
  return (
    <div className="studio">
      <div className="row studyTitle">
        <button className="outline" onClick={back}>
          <ArrowLeft />
          Games
        </button>
        <h2>{g.opening}</h2>
        {g.id && (
          <small>
            {g.speed} {clock(g.clock)} · {g.reason}
          </small>
        )}
      </div>
      <div className="workspace">
        <div className="play">
          {player(flip ? "white" : "black")}
          <div className="boardWrap">
            <div className={"evalbar " + (flip ? "flipped" : "")}>
              <div style={{ height: 50 + power(score ?? 0) * 50 + "%" }} />
            </div>
            <div className="board">
              <Chessboard
                key={retry ? "retry" : "game"}
                options={{
                  id: "study",
                  position: fen,
                  boardOrientation: flip ? "black" : "white",
                  showAnimations: preview,
                  animationDurationInMs: 280,
                  allowDragging: canPlay,
                  canDragPiece: ({ piece }) =>
                    piece.pieceType[0] === board.turn(),
                  allowDrawingArrows: false,
                  lightSquareStyle: { backgroundColor: "#e5e6e6" },
                  darkSquareStyle: { backgroundColor: "#8586ac" },
                  boardStyle: { overflow: "visible" },
                  squareRenderer: ({ square, piece, children }) => (
                    <div className="squareContent" style={styles[square]}>
                      {children}
                      {grade &&
                        square === last?.to &&
                        piece?.pieceType ===
                          last.color +
                            (last.promotion ?? last.piece).toUpperCase() && (
                          <MoveBadge grade={grade} onBoard />
                        )}
                    </div>
                  ),
                  darkSquareNotationStyle: { color: "#dedfec" },
                  lightSquareNotationStyle: { color: "#525372" },
                  onPieceDrop: ({ sourceSquare, targetSquare }) =>
                    !!targetSquare && play(sourceSquare, targetSquare),
                  onSquareClick: ({ square }) => click(square),
                  arrows: best?.uci
                    ? [
                        {
                          startSquare: best.uci.slice(0, 2),
                          endSquare: best.uci.slice(2, 4),
                          color: "rgba(103,52,232,0.84)",
                        },
                      ]
                    : [],
                }}
              />
              {promotion && (
                <div className="promotion">
                  <div>
                    {["Queen", "Rook", "Bishop", "Knight"].map((s, i) => (
                      <button
                        key={s}
                        onClick={() =>
                          play(
                            promotion.slice(0, 2),
                            promotion.slice(2),
                            "qrbn"[i],
                          )
                        }
                      >
                        {s}
                      </button>
                    ))}
                    <button onClick={() => promote(undefined)}>Cancel</button>
                  </div>
                </div>
              )}
            </div>
          </div>
          {player(flip ? "black" : "white")}
          <div className="playControls panel row">
            <b>{score != null ? format(score, mate) : "—"}</b>
            <button onClick={firstMove} aria-label="First move">
              <SkipBack />
            </button>
            <button aria-label="Previous move" onClick={() => moveBy(-1)}>
              <ChevronLeft />
            </button>
            <button aria-label="Next move" onClick={() => moveBy(1)}>
              <ChevronRight />
            </button>
            <button onClick={finalMove} aria-label="Last move">
              <SkipForward />
            </button>
            <button aria-label="Flip board" onClick={() => rotate(!flip)}>
              <ArrowDownUp />
            </button>
            <button
              aria-label="Piece sounds"
              aria-pressed={enabled}
              title={enabled ? "Mute piece sounds" : "Enable piece sounds"}
              onClick={toggle}
            >
              {enabled ? <Volume2 /> : <VolumeX />}
            </button>
          </div>
        </div>
        <aside className="panel">
          <div className="tabs">
            {g.id && (
              <button
                className={mode ? "on" : ""}
                onClick={() => switchMode(true)}
              >
                <ScanEye />
                Game Review
              </button>
            )}
            <button
              className={!mode ? "on" : ""}
              onClick={() => switchMode(false)}
            >
              <ChartNoAxesCombined />
              Analysis
            </button>
          </div>
          <div className="studyInner">
            {mode && settings}
            {mode && job.result && job.status !== "complete" && (
              <div className="secondaryReview">
                <b>Showing {job.result.quality} review</b>
                {busy ? progress : retryReview}
              </div>
            )}
            {mode ? (
              job.result && rows ? (
                <>
                  <div className="scorecards">
                    {(["white", "black"] as const).map((c) => (
                      <div key={c}>
                        <span className="row">
                          <i className={c} />
                          {g[c]}
                        </span>
                        <strong>
                          {job.result?.accuracy[c] ?? "—"}
                          <small> accuracy</small>
                        </strong>
                      </div>
                    ))}
                  </div>
                  <Graph rows={rows} ply={ply} go={go} />
                  {exploring ? (
                    <div className="exploreStatus">
                      <div className="row spread">
                        <h2>Variation</h2>
                        <span>{best ? format(best.cp, best.mate) : ""}</span>
                      </div>
                      <p>
                        {error ||
                          (!best
                            ? "Evaluating variation…"
                            : best.text ||
                              (board.isCheckmate() ? "Checkmate" : "Draw"))}
                      </p>
                      <button className="primary wide" onClick={() => go(ply)}>
                        <Undo2 />
                        Resume
                      </button>
                    </div>
                  ) : !target ? (
                    <>
                      <div className="row spread">
                        <h2>Game summary</h2>
                        <small>{keys.length} key moments</small>
                      </div>
                      <GradeBreakdown rows={rows} go={go} />
                      <button
                        className="primary wide"
                        onClick={() => go(next || 1)}
                      >
                        Start review
                        <ChevronRight />
                      </button>
                    </>
                  ) : (
                    <>
                      <div className="row spread">
                        <h2>
                          {number(ply - 1)}{" "}
                          {preview
                            ? target.best.san
                            : retry
                              ? "Your move"
                              : target.san}
                        </h2>
                        <span className="row">
                          <MoveBadge grade={preview ? "Best" : target.grade} />
                          {preview ? "Best" : target.grade}
                        </span>
                      </div>
                      {retry ? (
                        <>
                          <p>
                            {hint ||
                              (preview
                                ? "Stockfish’s recommendation. Returning to the game…"
                                : "") ||
                              "Try the move again on the board. Find the top engine choice for " +
                                target.color +
                                "."}
                          </p>
                          {reveal && (
                            <>
                              <p>{target.explanation}</p>
                              <p>Best line · {target.best.text}</p>
                            </>
                          )}
                          <div className="row buttons">
                            <button
                              className="soft"
                              disabled={preview || preparing}
                              onClick={() => {
                                tell("");
                                demonstrate();
                              }}
                            >
                              <Eye />
                              Reveal
                            </button>
                            <button className="outline" onClick={() => go(ply)}>
                              Back to review
                            </button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p>
                            {bad.includes(target.grade) && !reveal
                              ? missedMate
                                ? "You had a forced mate in " +
                                  Math.abs(target.best.mate!) +
                                  ". Try to find the first move."
                                : "The game move reduced " +
                                  target.color +
                                  "’s winning chances. Retry it or reveal the engine’s suggestion."
                              : target.explanation}
                          </p>
                          {target.confidence && reveal && (
                            <small className="gradeConfidence">
                              {target.confidence} confidence · Depth{" "}
                              {target.best.depth} before / {target.replyDepth}{" "}
                              after
                            </small>
                          )}
                          {target.best.san !== target.san &&
                            (!bad.includes(target.grade) || reveal) && (
                              <button className="line" onClick={showBest}>
                                <b>Best</b>
                                {target.best.text}
                                <ArrowUpRight />
                              </button>
                            )}
                          <div className="row buttons">
                            {bad.includes(target.grade) && !reveal && (
                              <button
                                className="outline"
                                onClick={() => show(true)}
                              >
                                Explain
                              </button>
                            )}
                            {bad.includes(target.grade) && !reveal && (
                              <button className="soft" onClick={showBest}>
                                <Eye />
                                Reveal
                              </button>
                            )}
                            {bad.includes(target.grade) && (
                              <button
                                className="outline"
                                onClick={() => {
                                  tryMove(true);
                                  show(false);
                                  select("");
                                }}
                              >
                                <RotateCcw />
                                Retry
                              </button>
                            )}
                            <button
                              className="soft"
                              onClick={() => go(next && next > ply ? next : 0)}
                            >
                              {next && next > ply
                                ? "Next key moment"
                                : "Summary"}
                              <ChevronRight />
                            </button>
                          </div>
                        </>
                      )}
                    </>
                  )}
                  {list}
                </>
              ) : (
                <div className="reviewProgress">
                  {busy || job.status === "idle" ? (
                    <>
                      <LoaderCircle className="spin" />
                      <h2>
                        {job.status === "starting"
                          ? "Starting Stockfish " + build
                          : "Reviewing your game"}
                      </h2>
                      {progress}
                    </>
                  ) : (
                    retryReview
                  )}
                </div>
              )
            ) : (
              <>
                <div className="row spread">
                  <h2>Stockfish 19 · {build}</h2>
                  <small>
                    {lines[0]?.depth ? "Depth " + lines[0].depth : ""}
                  </small>
                </div>
                <div className="lines">
                  {error ? (
                    <button onClick={() => restart(update + 1)}>
                      {error} · Retry
                    </button>
                  ) : !lines.length ? (
                    <p>Analyzing position…</p>
                  ) : !lines[0].uci ? (
                    <p>{board.isCheckmate() ? "Checkmate" : "Draw"}</p>
                  ) : (
                    lines.map((l) => (
                      <button
                        key={l.uci}
                        className="line"
                        onClick={() => {
                          playSound(l.san);
                          vary([...variation, ...sanLine(fen, l.pv)]);
                          step(index + 1);
                          select("");
                        }}
                      >
                        <b>{format(l.cp, l.mate)}</b>
                        <span>{l.text}</span>
                      </button>
                    ))
                  )}
                </div>
                {branch.length > 0 && (
                  <>
                    <div className="row spread">
                      <h2>Variation</h2>
                      <button className="link" onClick={() => go(ply)}>
                        <Undo2 />
                        {g.id ? "Return to game" : "Reset"}
                      </button>
                    </div>
                    <div className="moveList branch">
                      {branch.map((m, i) => (
                        <button
                          className={index === i + 1 ? "here" : ""}
                          onClick={() => navigateBranch(i + 1)}
                          key={i}
                        >
                          {number(ply + i)} {m}
                        </button>
                      ))}
                    </div>
                  </>
                )}
                {g.id && (
                  <>
                    <h2>Game moves</h2>
                    {list}
                  </>
                )}
                <p className="note">
                  Click or drag a piece to explore. Select an engine line to
                  play its first move. Use ← and → to step through moves.
                </p>
              </>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
