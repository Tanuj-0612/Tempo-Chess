import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Download,
  GraduationCap,
  History,
  Search,
  Star,
  Target,
  RotateCcw,
  Layers3,
} from "lucide-react";
import { Preview } from "./Dashboard";
import {
  api,
  Color,
  date,
  family,
  Game,
  Library,
  opponent,
  sample,
  Score,
} from "./model";
import { lessons } from "./lessons";
import {
  Entry,
  colorAt,
  mastery,
  numberMove,
  Opening,
  prepare,
  prettyMoves,
  round,
  Session,
  statId,
  useTraining,
} from "./training";
import Trainer from "./Trainer";
import "./openings.css";

const tabs = ["Explore", "From my games", "My training"];
const perPage = 12;
function Pager({
  page,
  total,
  set,
}: {
  page: number;
  total: number;
  set: (n: number) => void;
}) {
  return (
    <div className="pager row">
      <button
        aria-label="Previous page"
        disabled={!page}
        onClick={() => set(page - 1)}
      >
        <ChevronLeft />
      </button>
      <span>
        {page + 1} / {Math.max(1, Math.ceil(total / perPage))}
      </span>
      <button
        aria-label="Next page"
        disabled={total <= (page + 1) * perPage}
        onClick={() => set(page + 1)}
      >
        <ChevronRight />
      </button>
    </div>
  );
}
function Favorite({ active, click }: { active: boolean; click: () => void }) {
  return (
    <button
      aria-label={active ? "Remove favorite" : "Add favorite"}
      aria-pressed={active}
      className="icon opStar"
      onClick={click}
    >
      <Star fill={active ? "currentColor" : "none"} />
    </button>
  );
}
function FromGames({
  lib,
  scores,
  lines,
  launch,
  importGames,
}: {
  lib: Library;
  scores: Record<string, Score>;
  lines: Map<string, Opening>;
  launch: (s: Session) => void;
  importGames: () => void;
}) {
  const [group, pick] = useState(""),
    [page, setPage] = useState(0);
  const groups = useMemo(() => {
    const by = new Map<string, Game[]>();
    for (const g of lib.games) {
      if (!g.training?.line || !lines.has(g.training.line)) continue;
      const f = family(g);
      if (!by.has(f)) by.set(f, []);
      by.get(f)!.push(g);
    }
    return [...by].sort((a, b) => b[1].length - a[1].length);
  }, [lib.games, lines]);
  const games = useMemo(
    () =>
      groups
        .filter(([f]) => !group || group === f)
        .flatMap(([, gs]) => gs)
        .sort(
          (a, b) =>
            Number(!!scores[b.id]?.drill) - Number(!!scores[a.id]?.drill) ||
            b.time - a.time,
        ),
    [groups, group, scores],
  );
  return (
    <>
      <div className="row spread opHeading">
        <h2>
          {lib.user === sample ? "Sample games" : lib.user} · {games.length}{" "}
          matched
        </h2>
        <button className="outline" onClick={importGames}>
          <Download />
          Import games
        </button>
      </div>
      <p className="opText">
        Review mistakes appear first. A departure shows where a game left the
        catalog, even if the move was sound.
      </p>
      <div className="opHistory">
        <aside className="panel">
          <button
            className={!group ? "chosen" : ""}
            onClick={() => {
              pick("");
              setPage(0);
            }}
          >
            All openings <span>Games · Wins</span>
          </button>
          {groups.map(([name, set]) => (
            <button
              className={group === name ? "chosen" : ""}
              key={name}
              onClick={() => {
                pick(name);
                setPage(0);
              }}
            >
              <strong>{name}</strong>
              <span>
                {set.length} ·{" "}
                {round(
                  set.filter((g) => g.result === "Win").length,
                  set.length,
                )}
              </span>
            </button>
          ))}
        </aside>
        <div>
          {!games.length && (
            <div className="panel opEmpty">
              Import standard games to see your openings here.
            </div>
          )}
          {games.slice(page * perPage, (page + 1) * perPage).map((g) => {
            const drill = scores[g.id]?.drill,
              exit = g.training?.departure,
              suggestion = drill ?? exit;
            const suggested = suggestion?.line
              ? lines.get(suggestion.line)
              : undefined;
            const line = lines.get(g.training!.line!)!;
            const index = suggestion?.index;
            const side = index != null ? colorAt(index) : g.color;
            const practice =
              line.moves.length === 1 && g.color === "black" && suggested
                ? suggested
                : line;
            return (
              <article className="panel opGame" key={g.id}>
                <div>
                  <small>
                    {date(g.time)} · {g.color === "white" ? "White" : "Black"}{" "}
                    vs {opponent(g)} · {g.result}
                  </small>
                  <h3>{g.opening}</h3>
                  {exit && (
                    <p>
                      {colorAt(exit.ply) === g.color ? "You" : "Opponent"} left
                      the catalog with{" "}
                      <b>{numberMove(exit.ply, exit.played)}</b>.
                    </p>
                  )}
                  {suggested && index != null && (
                    <p>
                      {drill
                        ? drill.grade +
                          " on " +
                          numberMove(drill.ply, drill.played) +
                          ". Try "
                        : "Book option · "}
                      <b>
                        {numberMove(suggestion!.ply, suggested.moves[index])}
                      </b>{" "}
                      · {suggested.name}
                    </p>
                  )}
                </div>
                <div>
                  {suggested && side === g.color && index != null && (
                    <button
                      className="soft"
                      onClick={() =>
                        launch({
                          line: suggested,
                          mode: "Practice",
                          side,
                          start: index,
                        })
                      }
                    >
                      Retry position
                    </button>
                  )}
                  <button
                    className="outline"
                    onClick={() =>
                      launch({
                        line: practice,
                        mode: "Practice",
                        side: g.color,
                      })
                    }
                  >
                    {practice.moves.length === 1 && g.color === "black"
                      ? "Practice as White"
                      : "Practice line"}{" "}
                    <ArrowRight />
                  </button>
                </div>
              </article>
            );
          })}
          {!!games.length && (
            <Pager page={page} total={games.length} set={setPage} />
          )}
        </div>
      </div>
    </>
  );
}
export default function Openings({
  lib,
  scores,
  importGames,
  tab,
  setTab,
}: {
  lib: Library;
  scores: Record<string, Score>;
  importGames: () => void;
  tab: number;
  setTab: (n: number) => void;
}) {
  const training = useTraining(lib.user),
    { data, star } = training;
  const [catalog, fill] = useState<Opening[]>([]),
    [error, fail] = useState(""),
    [retry, reload] = useState(0);
  const [search, query] = useState(""),
    [filter, setFilter] = useState("All lines"),
    [level, setLevel] = useState("All levels"),
    [side, setSide] = useState("Either side"),
    [page, setPage] = useState(0);
  const [session, begin] = useState<Session>(),
    [roundId, next] = useState(0);
  const scroll = useRef(0);
  const [now, tick] = useState(Date.now);
  useEffect(() => {
    const controller = new AbortController();
    fail("");
    api<Entry[]>("openings", undefined, controller.signal)
      .then((rows) => fill(prepare(rows)))
      .catch((e) => {
        if (!controller.signal.aborted)
          fail(
            e.message === "Not Found"
              ? "This server is running an older version of Tempo. Restart it to load the opening catalog."
              : e.message,
          );
      });
    return () => controller.abort();
  }, [retry]);
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const lines = useMemo(
    () => new Map(catalog.map((l) => [l.id, l])),
    [catalog],
  );
  const studied = Object.entries(data.stats)
    .flatMap(([id, s]) => {
      const line = lines.get(id.slice(6));
      return line ? [{ line, side: id.slice(0, 5) as Color, s }] : [];
    })
    .sort((a, b) => a.s.due - b.s.due);
  const due = studied.filter((x) => x.s.due > 0 && x.s.due <= now);
  const misses = studied.filter((x) => x.s.missed.length);
  const totals = studied.reduce(
    (a, { s }) => [a[0] + s.correct, a[1] + s.attempts],
    [0, 0],
  );
  function launch(s: Session) {
    if (!session) scroll.current = window.scrollY;
    begin(
      s.line.moves.length === 1 && s.mode !== "Stockfish"
        ? { ...s, side: "white" }
        : s,
    );
    next((x) => x + 1);
    window.scrollTo(0, 0);
  }
  const filtered = useMemo(() => {
    const q = search
      .toLowerCase()
      .trim()
      .replace(/\d+\.+\s*/g, "")
      .replaceAll("’", "'");
    return catalog.filter(
      (l) =>
        (level === "All levels" || level === l.level) &&
        (side === "Either side" || l.side === side.toLowerCase()) &&
        (filter === "All lines" ||
          (filter === "Guided lessons"
            ? lessons[l.id]
            : data.stars.includes(l.id))) &&
        (l.name + " " + l.eco + " " + l.id).toLowerCase().includes(q),
    );
  }, [catalog, search, level, filter, side, data.stars]);
  const current = Math.max(
    0,
    Math.min(page, Math.ceil(filtered.length / perPage) - 1),
  );
  if (error)
    return (
      <div className="notice" role="alert">
        {error}
        <button onClick={() => reload(retry + 1)}>Retry</button>
      </div>
    );
  if (!catalog.length) return <div className="title">Loading openings…</div>;
  const nextReview = due.find(
    (x) => x.line !== session?.line || x.side !== session.side,
  );
  const nextMiss = misses.find(
    (x) => x.line !== session?.line || x.side !== session.side,
  );
  if (session)
    return (
      <Trainer
        nextReview={
          nextReview && {
            line: nextReview.line,
            side: nextReview.side,
            mode: "Practice",
          }
        }
        nextMiss={
          nextMiss && {
            line: nextMiss.line,
            side: nextMiss.side,
            mode: "Mistakes",
            start: nextMiss.s.missed[0],
          }
        }
        key={roundId}
        session={session}
        all={catalog}
        training={training}
        launch={launch}
        back={() => {
          begin(undefined);
          tick(Date.now());
          requestAnimationFrame(() => window.scrollTo(0, scroll.current));
        }}
      />
    );
  function change(n: number) {
    setPage(0);
    setTab(n);
    tick(Date.now());
  }
  return (
    <div className="openings">
      <div className="title row spread">
        <div>
          <h1>Openings</h1>
          <p className="opText">Study a line, then play it from memory.</p>
        </div>
        <div className="opStats row">
          <button onClick={() => change(2)}>
            <GraduationCap />
            <span>
              <b>{studied.filter((x) => x.s.stage).length}</b>Learned
            </span>
          </button>
          <button onClick={() => change(2)}>
            <Target />
            <span>
              <b>{round(totals[0], totals[1])}</b>Accuracy
            </span>
          </button>
          <button onClick={() => change(2)}>
            <CalendarClock />
            <span>
              <b>{due.length}</b>Due now
            </span>
          </button>
        </div>
      </div>
      <div className="opNav row">
        {[Layers3, History, GraduationCap].map((Icon, i) => (
          <button
            key={i}
            className={tab === i ? "chosen" : ""}
            aria-pressed={tab === i}
            onClick={() => change(i)}
          >
            <Icon />
            {tabs[i]}
          </button>
        ))}
      </div>
      {training.temporary && (
        <p role="alert">
          Browser storage unavailable. Progress lasts until you leave this page.
        </p>
      )}
      {tab === 0 && (
        <>
          <div className="opFilters">
            <label className="field">
              <Search />
              <input
                aria-label="Search openings"
                placeholder="Search by opening, ECO or moves"
                value={search}
                onChange={(e) => {
                  query(e.target.value);
                  setPage(0);
                }}
              />
            </label>
            {(
              [
                [
                  level,
                  setLevel,
                  ["All levels", "Beginner", "Intermediate", "Advanced"],
                ],
                [side, setSide, ["Either side", "White", "Black"]],
              ] as const
            ).map(([value, set, options], i) => (
              <select
                key={i}
                className="outline"
                aria-label={i ? "Suggested side" : "Difficulty"}
                value={value}
                onChange={(e) => {
                  set(e.target.value);
                  setPage(0);
                }}
              >
                {options.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </select>
            ))}
            {["Guided lessons", "Favorites"].map((item, i) => (
              <button
                className={filter === item ? "soft" : "outline"}
                key={item}
                aria-pressed={filter === item}
                onClick={() => {
                  setFilter(filter === item ? "All lines" : item);
                  setPage(0);
                }}
              >
                {i ? <Star /> : <BookOpen />}
                {item}
              </button>
            ))}
          </div>
          <div className="row spread subheading">
            <h2>
              {filter === "All lines" ? "Opening library" : filter}
              <span>{filtered.length.toLocaleString("en-US")}</span>
            </h2>
            <Pager page={current} total={filtered.length} set={setPage} />
          </div>
          <div className="opGrid">
            {filtered
              .slice(current * perPage, (current + 1) * perPage)
              .map((l) => {
                const guide = lessons[l.id],
                  stat = data.stats[statId(l, l.side)];
                return (
                  <article className="panel opCard" key={l.id}>
                    <button
                      className="opCardBody"
                      title={l.name + " · " + prettyMoves(l.moves)}
                      onClick={() =>
                        launch({
                          line: l,
                          side: l.side,
                          mode: guide ? "Learn" : "Practice",
                        })
                      }
                    >
                      <Preview
                        label="Opening position"
                        g={{ ...l, color: l.side }}
                      />
                      <div className="opInfo">
                        <div className="opMeta row">
                          <span>{l.eco}</span> <i className={l.side} />
                          {l.side === "white" ? "White" : "Black"}
                        </div>
                        <h3>{guide ? l.family : l.name}</h3>
                        <p>{guide ? guide.theme : prettyMoves(l.moves)}</p>
                        <div className="row opLevel">
                          <span className={l.level}>{l.level}</span>
                          {guide && (
                            <span>
                              <BookOpen /> Guided
                            </span>
                          )}
                          {!!stat?.stage && (
                            <small>{mastery(stat.stage)}</small>
                          )}
                        </div>
                      </div>
                    </button>
                    <Favorite
                      active={data.stars.includes(l.id)}
                      click={() => star(l.id)}
                    />
                  </article>
                );
              })}
          </div>
          {!filtered.length && (
            <div className="panel opEmpty">
              <h2>
                {filter === "Favorites" && !data.stars.length
                  ? "Star a line to save it here"
                  : "No matching openings"}
              </h2>
              <button
                className="soft"
                onClick={() => {
                  setFilter("All lines");
                  query("");
                  setLevel("All levels");
                  setSide("Either side");
                  setPage(0);
                }}
              >
                Show all lines
              </button>
            </div>
          )}
          <p className="opText opFoot">
            You can train either side when both have moves. Difficulty for
            unguided lines is estimated from length.
          </p>
        </>
      )}
      {tab === 1 && (
        <FromGames {...{ lib, scores, lines, launch, importGames }} />
      )}
      {tab === 2 && (
        <>
          <div className="row spread opHeading">
            <h2>Review schedule</h2>
            <div className="row">
              <button
                className="outline"
                disabled={!misses.length}
                onClick={() =>
                  launch({
                    line: misses[0].line,
                    side: misses[0].side,
                    mode: "Mistakes",
                    start: misses[0].s.missed[0],
                  })
                }
              >
                <RotateCcw />
                Review mistakes (
                {misses.reduce((n, x) => n + x.s.missed.length, 0)})
              </button>
              <button
                className="primary"
                disabled={!due.length}
                onClick={() =>
                  launch({
                    line: due[0].line,
                    side: due[0].side,
                    mode: "Practice",
                  })
                }
              >
                Review due ({due.length})
              </button>
            </div>
          </div>
          <p className="opText">
            Complete a line to learn it. Clean recalls extend the interval up to
            30 days. Accuracy counts unassisted first tries. Progress stays in
            this browser for {lib.user === sample ? "sample games" : lib.user}.
          </p>
          {!studied.length && (
            <div className="panel opEmpty">
              <GraduationCap />
              <h2>Your first lesson starts here</h2>
              <button className="primary" onClick={() => change(0)}>
                Explore openings
              </button>
            </div>
          )}
          {studied.map(({ line, side, s }) => (
            <article key={statId(line, side)} className="panel opGame">
              <div>
                <small>
                  {line.eco} · {side} ·{" "}
                  {!s.due
                    ? "In progress"
                    : s.due <= now
                      ? "Due now"
                      : "Review " + date(s.due / 1000)}
                </small>
                <h3>{line.name}</h3>
                <p>
                  {mastery(s.stage)} mastery · {round(s.correct, s.attempts)}{" "}
                  accuracy · {s.missed.length} missed
                </p>
              </div>
              <div>
                {!!s.missed.length && (
                  <button
                    className="soft"
                    onClick={() =>
                      launch({
                        line,
                        side,
                        mode: "Mistakes",
                        start: s.missed[0],
                      })
                    }
                  >
                    Retry mistakes
                  </button>
                )}
                <button
                  className="outline"
                  onClick={() => launch({ line, side, mode: "Practice" })}
                >
                  <CheckCircle2 />
                  Practice
                </button>
              </div>
            </article>
          ))}
        </>
      )}
    </div>
  );
}
