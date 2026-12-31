import { useEffect, useMemo, useRef, useState } from "react";
import { Chess, Move, Square } from "chess.js";
import { Chessboard } from "react-chessboard";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Cpu,
  Lightbulb,
  RotateCcw,
  Star,
  Volume2,
  VolumeX,
} from "lucide-react";
import { analyze, useEngine } from "./engine";
import { usePieceSounds } from "./usePieceSounds";
import { lessons } from "./lessons";
import {
  branches,
  colorAt,
  mastery,
  Mode,
  numberMove,
  Opening,
  prettyMoves,
  Session,
  statId,
  Training,
} from "./training";

const startFen = new Chess().fen();
const modes: Mode[] = ["Learn", "Practice", "Test", "Random"];
function gameResult(board: Chess) {
  if (board.isCheckmate())
    return (board.turn() === "b" ? "White" : "Black") + " wins by checkmate";
  if (board.isStalemate()) return "Draw by stalemate";
  if (board.isThreefoldRepetition()) return "Draw by repetition";
  return "Draw";
}
export default function Trainer({
  session,
  training,
  all,
  launch,
  back,
  nextReview,
  nextMiss,
}: {
  nextReview?: Session;
  nextMiss?: Session;
  session: Session;
  training: Training;
  all: Opening[];
  launch: (s: Session) => void;
  back: () => void;
}) {
  const { build } = useEngine();
  const { line, side, mode, start = 0 } = session,
    { moves } = line;
  const guide = lessons[line.id],
    engine = mode === "Stockfish",
    learn = mode === "Learn",
    retrying = mode === "Mistakes";
  const { data, record, star } = training;
  const stat = data.stats[statId(line, side)],
    favorite = data.stars.includes(line.id);
  const { enabled, toggle, playSound } = usePieceSounds();
  const [ply, go] = useState(engine ? moves.length : start),
    [extra, extend] = useState<string[]>([]);
  const [selected, select] = useState(""),
    [hint, show] = useState(false),
    [wrong, warn] = useState(""),
    [missed, mark] = useState<number[]>([]);
  const [paused, pause] = useState(false),
    [promotion, promote] = useState<string>();
  const [failure, fail] = useState(""),
    [attempt, retry] = useState(0);
  const [lookup, find] = useState(""),
    [expanded, expand] = useState(false);
  const variants = useMemo(() => branches(line, side, all), [line, side, all]);
  const path = useMemo(() => {
    const b = new Chess();
    return moves.map((m) => b.move(m));
  }, [line]);
  const board = useMemo(() => {
    if (!engine) return new Chess(path[ply - 1]?.after ?? startFen);
    const b = new Chess();
    for (const m of moves.concat(extra)) b.move(m);
    return b;
  }, [path, ply, extra]);
  const length = retrying ? start + 1 : moves.length;
  const done = engine ? board.isGameOver() : ply >= length;
  // A guided line can end via a board move, an automatic reply or playback.
  const learned = useRef(false);
  useEffect(() => {
    if (learn && done && !learned.current) {
      learned.current = true;
      record(session, length - 1, true, true);
    }
  }, [learn, done, session, length, record]);
  const myTurn = board.turn() === side[0] && !done;
  const expected = path[ply],
    last = engine ? board.history({ verbose: true }).at(-1) : path[ply - 1];
  const reveal = (learn || hint) && !done && !engine;
  const sound = useRef(playSound);
  sound.current = playSound;
  const played = moves.slice(0, ply).concat(extra);
  const notation = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notation.current)
      notation.current.scrollTop = notation.current.scrollHeight;
  }, [played.length]);
  useEffect(() => {
    if (myTurn || done || paused) return;
    if (!engine) {
      const timer = setTimeout(() => {
        sound.current(moves[ply]);
        go(ply + 1);
      }, 550);
      return () => clearTimeout(timer);
    }
    const request = new AbortController();
    fail("");
    analyze(startFen, moves.concat(extra), request.signal, 1)
      .then((rows) => {
        if (request.signal.aborted) return;
        const san = rows[0]?.san;
        if (!san) throw Error("Stockfish returned no move.");
        new Chess(board.fen()).move(san);
        sound.current(san);
        extend((prev) => [...prev, san]);
      })
      .catch((e) => {
        if (!request.signal.aborted) fail(e.message);
      });
    return () => request.abort();
  }, [board, attempt, paused, build]);
  function move(from: string, to: string, piece?: string) {
    if (!myTurn) return false;
    const choices = board
      .moves({ square: from as Square, verbose: true })
      .filter((m) => m.to === to);
    if (!choices.length) return false;
    if (!piece && choices[0].promotion) {
      promote(from + to);
      return false;
    }
    promote(undefined);
    select("");
    const move = choices.find((m) => m.promotion === piece);
    if (!move) return false;
    if (engine) {
      playSound(move.san);
      extend([...extra, move.san]);
      return true;
    }
    if (move.san !== expected.san) {
      warn(move.san + " is outside this line. Try again.");
      if (!missed.includes(ply)) {
        mark([...missed, ply]);
        if (!learn) record(session, ply, false, false);
      }
      return false;
    }
    if (!learn && !missed.includes(ply))
      record(session, ply, true, ply + 2 >= length);
    playSound(move.san);
    warn("");
    show(false);
    pause(false);
    go(ply + 1);
    return true;
  }
  function click(sq: string) {
    if (!myTurn) return;
    if (selected === sq) {
      select("");
      return;
    }
    if (board.get(sq as Square)?.color === side[0]) select(sq);
    else if (selected) move(selected, sq);
  }
  function navigate(i: number) {
    select("");
    warn("");
    show(false);
    pause(true);
    go(i);
    promote(undefined);
    if (i > 0) sound.current(moves[i - 1]);
  }
  function choose(m: Mode) {
    if (m === "Random") {
      const r = variants.random;
      if (r.length)
        launch({
          line: r[Math.floor(Math.random() * r.length)],
          side,
          mode: m,
        });
    } else launch({ line, mode: m, side });
  }
  const styles: Record<string, React.CSSProperties> = {};
  function tint(m: Move | undefined, c: string) {
    if (m) styles[m.from] = styles[m.to] = { backgroundColor: c };
  }
  tint(last, "#cede7088");
  if (reveal) tint(expected, "#b491ffb0");
  if (selected) {
    styles[selected] = { backgroundColor: "#c5a6fc" };
    for (const m of board.moves({ square: selected as Square, verbose: true }))
      styles[m.to] = {
        background: m.isCapture()
          ? "radial-gradient(transparent 58%,#32205280 59%)"
          : "radial-gradient(#32205280 19%,transparent 20%)",
      };
  }
  const hide = mode === "Test" || mode === "Random";
  const status = done
    ? engine
      ? gameResult(board)
      : retrying
        ? "Position complete"
        : mode === "Test" && missed.length
          ? "Test finished"
          : "Line complete"
    : failure
      ? "Engine unavailable"
      : myTurn
        ? reveal
          ? "Play " + numberMove(ply, expected.san)
          : "Your move"
        : engine
          ? "Stockfish is thinking…"
          : paused
            ? "Playback paused"
            : "Opponent’s move";
  const alternative = useMemo(
    () =>
      variants.options.filter((l) =>
        (l.name + " " + l.eco + " " + l.id)
          .toLowerCase()
          .includes(lookup.trim().toLowerCase()),
      ),
    [variants, lookup],
  );
  const remaining = stat?.missed ?? [];
  const noteIndex = done ? ply - 1 : ply;
  const turns = moves
    .slice(start, length)
    .filter((_, i) => colorAt(start + i) === side).length;
  return (
    <div className="trainer">
      <div className="row opHeading">
        <button
          className="outline"
          aria-label="Back to openings"
          onClick={back}
        >
          <ArrowLeft /> Openings
        </button>
        <h2>{mode === "Random" && !done ? line.family : line.name}</h2>
        <button
          aria-label={favorite ? "Remove favorite" : "Add favorite"}
          className="icon opStar"
          aria-pressed={favorite}
          onClick={() => star(line.id)}
        >
          <Star fill={favorite ? "currentColor" : "none"} />
        </button>
      </div>
      <div className="trainingGrid">
        <div className="opPlay">
          <div className="board">
            <Chessboard
              options={{
                id: "opening",
                position: board.fen(),
                boardOrientation: side,
                showAnimations: false,
                allowDrawingArrows: false,
                allowDragging: myTurn,
                canDragPiece: ({ piece }) => piece.pieceType[0] === side[0],
                lightSquareStyle: { backgroundColor: "#e5e6e6" },
                darkSquareStyle: { backgroundColor: "#8586ac" },
                darkSquareNotationStyle: { color: "#dedfec" },
                lightSquareNotationStyle: { color: "#525372" },
                squareStyles: styles,
                onSquareClick: ({ square }) => click(square),
                onPieceDrop: ({ sourceSquare, targetSquare }) =>
                  !!targetSquare && move(sourceSquare, targetSquare),
                arrows: reveal
                  ? [
                      {
                        startSquare: expected.from,
                        endSquare: expected.to,
                        color: "rgba(99,50,222,.85)",
                      },
                    ]
                  : [],
              }}
            />
            {promotion && (
              <div className="promotion">
                <div>
                  {["Queen", "Rook", "Bishop", "Knight"].map((name, i) => (
                    <button
                      key={name}
                      onClick={() =>
                        move(
                          promotion.slice(0, 2),
                          promotion.slice(2),
                          "qrbn"[i],
                        )
                      }
                    >
                      {name}
                    </button>
                  ))}
                  <button onClick={() => promote(undefined)}>Cancel</button>
                </div>
              </div>
            )}
          </div>
          <div className="row opTools panel">
            <label className="row">
              <i className={side} />
              <select
                aria-label="Play as"
                value={side}
                onChange={(e) =>
                  launch({
                    line,
                    mode: retrying ? "Practice" : mode,
                    side: e.target.value === "white" ? "white" : "black",
                  })
                }
              >
                <option value="white">Play as White</option>
                <option value="black" disabled={moves.length === 1 && !engine}>
                  Play as Black
                </option>
              </select>
            </label>
            <button
              className="icon"
              aria-label="Piece sounds"
              aria-pressed={enabled}
              onClick={toggle}
            >
              {enabled ? <Volume2 /> : <VolumeX />}
            </button>
            <button
              className="icon"
              aria-label="Restart"
              onClick={() => launch(session)}
            >
              <RotateCcw />
            </button>
            {learn && (
              <>
                <button
                  className="icon"
                  aria-label="Previous move"
                  disabled={!ply}
                  onClick={() => navigate(ply - 1)}
                >
                  <ChevronLeft />
                </button>
                <button
                  className="icon"
                  aria-label="Next move"
                  disabled={done}
                  onClick={() => navigate(ply + 1)}
                >
                  <ChevronRight />
                </button>
              </>
            )}
          </div>
        </div>
        <div className="opSide">
          <section className="panel opCoach">
            <div className="opModes">
              {modes.map((m) => (
                <button
                  key={m}
                  aria-pressed={m === mode}
                  disabled={m === "Random" && !variants.random.length}
                  title={
                    m === "Random"
                      ? "Practice a related line with a different opponent reply"
                      : m
                  }
                  onClick={() => choose(m)}
                >
                  {m}
                </button>
              ))}
            </div>
            <div className="row spread opKicker">
              <span>
                {engine
                  ? "Stockfish 19"
                  : retrying
                    ? "Mistake review"
                    : mode === "Random"
                      ? "Random variation"
                      : guide && learn
                        ? "Guided lesson"
                        : mode}{" "}
                · {line.eco}
              </span>
              <span>
                {engine
                  ? extra.length + " plies"
                  : retrying
                    ? "1 position"
                    : ply + " / " + length + " plies"}
              </span>
            </div>
            {!engine && (
              <div className="opTrack">
                <i
                  style={{
                    width: ((ply - start) / (length - start)) * 100 + "%",
                  }}
                />
              </div>
            )}
            <div aria-live="polite">
              <h2>
                {done && <CheckCircle2 />}
                {status}
              </h2>
              {wrong && <p className="opWrong">{wrong}</p>}
              {failure && (
                <>
                  <p className="opWrong">{failure}</p>
                  <button
                    className="soft"
                    onClick={() => {
                      fail("");
                      retry(attempt + 1);
                    }}
                  >
                    Retry engine
                  </button>
                </>
              )}
              {learn && guide && (
                <div className="opNotes">
                  {myTurn && ply > 0 && (
                    <p>
                      <b>{numberMove(ply - 1, moves[ply - 1])}</b>{" "}
                      {guide.notes[ply - 1]}
                    </p>
                  )}
                  <p>
                    <b>{numberMove(noteIndex, moves[noteIndex])}</b>{" "}
                    {guide.notes[noteIndex]}
                  </p>
                </div>
              )}
              {learn && !guide && !done && (
                <p>
                  Follow the arrow to learn this sequence. Use the controls
                  below the board to step through it.
                </p>
              )}
              {!done && !engine && !learn && (
                <p>
                  {mode === "Test"
                    ? "Play the line without hints. Only first tries count."
                    : mode === "Random"
                      ? "The opponent follows a related variation. Recall this line or ask for a hint."
                      : retrying
                        ? "Find the move you missed. Solve it without a hint to clear it."
                        : "Play the book move from memory. Hints count as missed attempts."}
                </p>
              )}
              {engine && !done && (
                <p>
                  Continue from the final position as {side}. Stockfish 19 plays
                  the other side.
                </p>
              )}
              {done && !engine && !learn && (
                <p>
                  {turns - missed.length} of {turns} moves correct on the first
                  try. {stat && mastery(stat.stage) + " mastery."}
                </p>
              )}
            </div>
            <div className="row opActions">
              {myTurn && !engine && !learn && mode !== "Test" && (
                <button
                  className="soft"
                  disabled={hint}
                  onClick={() => {
                    show(true);
                    if (!missed.includes(ply)) {
                      record(session, ply, false, false);
                      mark([...missed, ply]);
                    }
                  }}
                >
                  <Lightbulb />
                  Hint
                </button>
              )}
              {paused && !myTurn && !done && (
                <button className="soft" onClick={() => pause(false)}>
                  Resume
                </button>
              )}
              {done && (
                <>
                  {!remaining.length && retrying && nextMiss && (
                    <button className="soft" onClick={() => launch(nextMiss)}>
                      Next mistake
                    </button>
                  )}
                  {!remaining.length && mode === "Practice" && nextReview && (
                    <button className="soft" onClick={() => launch(nextReview)}>
                      Next review
                    </button>
                  )}
                  {remaining.length > 0 && (
                    <button
                      className="primary"
                      onClick={() =>
                        launch({
                          line,
                          side,
                          mode: "Mistakes",
                          start: remaining[0],
                        })
                      }
                    >
                      Review mistakes
                    </button>
                  )}
                  <button
                    className={remaining.length ? "outline" : "primary"}
                    onClick={() =>
                      choose(
                        learn || engine || retrying
                          ? "Practice"
                          : mode === "Practice" && !missed.length
                            ? "Test"
                            : mode,
                      )
                    }
                  >
                    {learn || engine || retrying
                      ? "Practice line"
                      : mode === "Practice" && !missed.length
                        ? "Take test"
                        : mode === "Random"
                          ? "Next variation"
                          : "Try again"}
                    <ArrowRight />
                  </button>
                </>
              )}
              {!engine && (learn || done) && (
                <button className="outline" onClick={() => choose("Stockfish")}>
                  <Cpu />
                  Play Stockfish
                </button>
              )}
            </div>
            {played.length > 0 && (
              <div ref={notation} className="opNotation">
                {played.map((m, i) =>
                  learn ? (
                    <button key={i} onClick={() => navigate(i + 1)}>
                      {numberMove(i, m)}
                    </button>
                  ) : (
                    <span key={i}>{numberMove(i, m)}</span>
                  ),
                )}
              </div>
            )}
            {done && hide && <p>{line.name}</p>}
            {done && !engine && stat && stat.due > 0 && (
              <p>
                {stat.due <= Date.now()
                  ? "Review due now"
                  : "Next review · " + new Date(stat.due).toLocaleDateString()}
              </p>
            )}
          </section>
          {guide && (learn || done) && (
            <section className="panel opStrategy">
              <h2>
                <BookOpen />
                {guide.theme}
              </h2>
              <h4>Middlegame plan</h4>
              <p>{guide.plan}</p>
              <h4>Watch out</h4>
              <p>{guide.trap}</p>
            </section>
          )}
          {!!variants.options.length && (!hide || done) && (
            <details
              className="panel opBranches"
              onToggle={(e) => expand(e.currentTarget.open)}
            >
              <summary>Related lines · {variants.options.length}</summary>
              <label className="field">
                <input
                  placeholder="Find a variation"
                  value={lookup}
                  onChange={(e) => find(e.target.value)}
                />
              </label>
              <div>
                {expanded &&
                  alternative.map((l) => (
                    <button
                      key={l.id}
                      onClick={() =>
                        launch({
                          line: l,
                          side,
                          mode: learn ? "Learn" : "Practice",
                        })
                      }
                    >
                      <span>
                        {l.eco} · {l.name}
                      </span>
                      <small>{prettyMoves(l.moves)}</small>
                    </button>
                  ))}
                {!alternative.length && <p>No matching variations</p>}
              </div>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
