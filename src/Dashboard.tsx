import React, { useState, useMemo, useEffect, memo } from "react";
import {
  ChartPie,
  Search,
  SlidersHorizontal,
  ChevronDown,
  RefreshCw,
  Download,
  BookOpen,
  CalendarDays,
  ChartNoAxesCombined,
  Timer,
  Clock3,
  Zap,
  Flame,
  X,
  ChevronRight,
  ScanEye,
  ChevronLeft,
  ArrowDown,
  ArrowUp,
  Equal,
} from "lucide-react";
import { defaultPieces } from "react-chessboard";
import {
  clock,
  date,
  Game,
  Library,
  Score,
  times,
  opponent,
  family,
} from "./model";

export const Preview = memo(function Preview({
  g,
  label = "Final position",
}: {
  g: Pick<Game, "final" | "last" | "color">;
  label?: string;
}) {
  if (!g.final) return <div className="preview unavailable">No preview</div>;
  const cells = g.final
    .split(" ")[0]
    .replaceAll("/", "")
    .replace(/\d/g, (n) => " ".repeat(+n))
    .split("");
  if (g.color === "black") cells.reverse();
  return (
    <div role="img" aria-label={label} className="preview">
      {cells.map((p, i) => {
        const n = g.color === "black" ? 63 - i : i;
        const sq = "abcdefgh"[n % 8] + (8 - Math.floor(n / 8));
        const Piece =
          p === " "
            ? null
            : defaultPieces[
                (p.toUpperCase() === p ? "w" : "b") + p.toUpperCase()
              ];
        return (
          <span
            className={(i + Math.floor(i / 8)) % 2 ? "dk" : ""}
            key={i}
            style={g.last.includes(sq) ? { background: "#d5d77c" } : {}}
          >
            {Piece && <Piece />}
          </span>
        );
      })}
    </div>
  );
});
const pct = (a: number, b: number) =>
  b ? +((a * 100) / b).toFixed(1) + "%" : "—";
function counts(games: Game[]) {
  let w = 0,
    d = 0,
    l = 0;
  for (const g of games)
    g.result === "Win" ? w++ : g.result === "Draw" ? d++ : l++;
  return [w, d, l];
}
const labels = ["Wins", "Draws", "Losses"],
  colors = ["var(--win)", "var(--draw)", "var(--loss)"];
function Summary({
  games,
  pick,
}: {
  games: Game[];
  pick: (s: string) => void;
}) {
  const [page, change] = useState(0);
  useEffect(() => change(0), [games]);
  const total = games.length;
  const stats = counts(games);
  const groups = useMemo(() => {
    const groups = new Map<string, Game[]>();
    for (const g of games) {
      const f = family(g);
      if (!groups.has(f)) groups.set(f, []);
      groups.get(f)!.push(g);
    }
    return [...groups].sort((a, b) => b[1].length - a[1].length);
  }, [games]);
  let offset = 0;
  return (
    <section className="summary">
      <article className="panel">
        <div className="row spread">
          <h2>
            <ChartPie />
            Performance
          </h2>
          <span className="subtle">{total.toLocaleString()} games</span>
        </div>
        <div className="row metrics">
          <div className="donut">
            <svg viewBox="0 0 120 120">
              <circle r="52" cx="60" cy="60" stroke="var(--line)" />
              {stats.map((v, i) => {
                const size = (v / (total || 1)) * 100,
                  start = offset;
                offset += size;
                return v > 0 ? (
                  <circle
                    key={i}
                    r="52"
                    cx="60"
                    cy="60"
                    stroke={colors[i]}
                    pathLength="100"
                    strokeDasharray={
                      Math.max(0.18, size - (size === 100 ? 0 : 0.85)) + " 100"
                    }
                    strokeDashoffset={-start}
                  />
                ) : null;
              })}
            </svg>
            <div>
              <strong>{pct(stats[0], total)}</strong>
              <span>Win rate</span>
            </div>
          </div>
          <div className="legend">
            {stats.map((n, i) => (
              <div key={i}>
                <i style={{ background: colors[i] }} />
                {labels[i]}
                <b>{n}</b>
                <span>{pct(n, total)}</span>
              </div>
            ))}
          </div>
        </div>
      </article>
      <article className="panel">
        <div className="row spread">
          <h2>
            <BookOpen />
            Top openings
          </h2>
          {groups.length > 4 && (
            <div className="row pager">
              <button
                aria-label="Previous openings"
                disabled={!page}
                onClick={() => change(page - 1)}
              >
                <ChevronLeft />
              </button>
              <button
                aria-label="Next openings"
                disabled={page * 4 + 4 >= groups.length}
                onClick={() => change(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
          )}
        </div>
        <div className="openingList">
          {groups.length ? (
            groups.slice(page * 4, page * 4 + 4).map(([name, gs]) => {
              const ns = counts(gs);
              return (
                <button
                  key={name}
                  onClick={() => pick(name)}
                  title={
                    "Filter " + name + " · " + ns.join(" / ") + " W / D / L"
                  }
                >
                  <span>{name}</span>
                  <small>{gs.length}</small>
                  <div className="bar">
                    {ns.map((v, i) =>
                      v ? (
                        <i key={i} style={{ background: colors[i], flex: v }} />
                      ) : null,
                    )}
                  </div>
                  <b>{pct(ns[0], gs.length)}</b>
                </button>
              );
            })
          ) : (
            <p>No opening data in this selection.</p>
          )}
        </div>
      </article>
    </section>
  );
}
const defaultFilters = {
  search: "",
  speed: "",
  color: "",
  result: "",
  opening: "",
  rated: "",
  min: "",
  max: "",
  period: "",
  from: "",
  to: "",
};
function Sel({
  label,
  value,
  onChange,
  options,
  icon,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  icon?: React.ReactNode;
}) {
  return (
    <div className={"choose " + (value ? "selected" : "")}>
      {icon}
      <span>{value || label}</span>
      <ChevronDown />
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{label}</option>
        {options.map((o) => (
          <option key={o}>{o}</option>
        ))}
      </select>
    </div>
  );
}
function Card({
  g,
  score,
  enter,
}: {
  g: Game;
  score?: Score;
  enter: (g: Game, r: boolean) => void;
}) {
  const Speed =
    (
      { Rapid: Timer, Blitz: Zap, Bullet: Flame } as Record<
        string,
        typeof Timer
      >
    )[g.speed] || Clock3;
  const Outcome =
    g.result === "Win" ? ArrowUp : g.result === "Loss" ? ArrowDown : Equal;
  return (
    <article className="card panel">
      <Preview g={g} />
      <div className="players">
        {(["white", "black"] as const).map((c) => (
          <div className={"row player " + (g.color === c ? "me" : "")} key={c}>
            <i className={c} />
            <b title={g[c]}>{g[c]}</b>
            <span>{c === "white" ? g.wr : g.br}</span>
          </div>
        ))}
        <div className="row format">
          <Speed className={g.speed} size={15} />
          {g.speed} {clock(g.clock)} <span>·</span> {times(g.time)}
        </div>
      </div>
      <div className="outcome">
        <span className={"badge " + g.result}>
          <Outcome />
          {g.result}
        </span>
        <small>{g.reason}</small>
      </div>
      <div className="detail">
        <strong>{family(g)}</strong>
        <span>
          {g.opening.split(": ")[1]?.split(",")[0] ||
            g.issue ||
            g.eco ||
            "Opening"}
        </span>
        <small>
          {g.count ? g.count + " moves" : "—"}
          {score && score[g.color] != null
            ? " · " +
              score[g.color] +
              "% accuracy · " +
              score.blunders +
              " blunder" +
              (score.blunders === 1 ? "" : "s")
            : ""}
        </small>
      </div>
      <div className="actions">
        <button
          disabled={!!g.issue}
          className="soft"
          onClick={() => enter(g, true)}
        >
          <ScanEye />
          {score ? "View review" : "Game Review"}
        </button>
        <button
          disabled={!!g.issue}
          className="outline"
          onClick={() => enter(g, false)}
        >
          <ChartNoAxesCombined />
          Analysis
        </button>
      </div>
    </article>
  );
}
export default function Dashboard({
  lib,
  scores,
  refresh,
  show,
  enter,
  loading,
}: {
  lib: Library;
  scores: Record<string, Score>;
  refresh: () => void;
  show: () => void;
  enter: (g: Game, r: boolean) => void;
  loading: boolean;
}) {
  const [f, set] = useState(defaultFilters),
    [advanced, toggle] = useState(false),
    [limit, more] = useState(20);
  const update = (k: keyof typeof f, v: string) => {
    set((p) => ({ ...p, [k]: v }));
    more(20);
  };
  const sel = (
    k: keyof typeof f,
    label: string,
    ops: string[],
    icon?: React.ReactNode,
  ) => (
    <Sel
      label={label}
      options={ops}
      icon={icon}
      value={f[k]}
      onChange={(v) => update(k, v)}
    />
  );
  const today = date(Date.now() / 1000);
  const games = useMemo(
    () =>
      lib.games
        .filter((g) => {
          const rating = g.color === "black" ? g.wr : g.br;
          return (
            (!f.search ||
              opponent(g)
                .toLowerCase()
                .includes(f.search.toLowerCase().trim())) &&
            (!f.result || g.result === f.result) &&
            (!f.speed || g.speed === f.speed) &&
            (!f.color || g.color === f.color.toLowerCase()) &&
            (!f.rated || g.rated === (f.rated === "Rated")) &&
            (!f.opening || family(g) === f.opening) &&
            (!f.min || rating >= +f.min) &&
            (!f.max || rating <= +f.max) &&
            (!f.period ||
              (f.period === "Today"
                ? date(g.time) === today
                : f.period === "Custom"
                  ? (!f.from || date(g.time) >= f.from) &&
                    (!f.to || date(g.time) <= f.to)
                  : g.time > Date.now() / 1000 - parseInt(f.period) * 86400))
          );
        })
        .sort((a, b) => b.time - a.time),
    [lib.games, f, today],
  );
  const filters = Object.entries(f).filter(
    ([k, v]) => v && !["from", "to"].includes(k),
  );
  const openings = useMemo(
    () => [...new Set(lib.games.map(family))].sort(),
    [lib.games],
  );
  return (
    <>
      <div className="row title spread">
        <div>
          <h1>Games</h1>
          <span className="mobilePlayer">
            {lib.user === "@sample" ? "Sample games" : lib.user}
          </span>
        </div>
        <div className="row buttons">
          <button
            className="outline"
            aria-label="Refresh"
            onClick={refresh}
            disabled={loading}
          >
            <RefreshCw className={loading ? "spin" : ""} />
            Refresh
          </button>
          <button onClick={show} className="primary">
            <Download />
            Import games
          </button>
        </div>
      </div>
      {lib.running && (
        <div className="notice" role="status">
          {lib.progress || "Checking games…"} · {lib.games.length} loaded
        </div>
      )}
      {lib.error && (
        <div role="alert" className="notice">
          {lib.error}
          <button onClick={refresh}>Retry</button>
        </div>
      )}
      <Summary
        games={games}
        pick={(s) => update("opening", s === f.opening ? "" : s)}
      />
      <div className="row subheading spread">
        <h2>
          Game history <span>{games.length}</span>
        </h2>
        {sel(
          "period",
          lib.days
            ? lib.days === 365
              ? "Last year"
              : "Last " + lib.days + " days"
            : "All time",
          ["Today", "7 days", "30 days", "90 days", "Custom"].filter(
            (s) => !lib.days || !(parseInt(s) >= lib.days),
          ),
          <CalendarDays />,
        )}
      </div>
      <div className="controls">
        <div className="field">
          <Search />
          <input
            placeholder="Search opponent"
            aria-label="Search opponent"
            value={f.search}
            onChange={(e) => update("search", e.target.value)}
          />
          {f.search && (
            <button
              aria-label="Clear search"
              onClick={() => update("search", "")}
            >
              <X />
            </button>
          )}
        </div>
        {sel(
          "speed",
          "Time control",
          ["Rapid", "Blitz", "Bullet", "Daily"],
          <Timer />,
        )}
        {sel("result", "Result", ["Win", "Draw", "Loss"])}
        {sel("color", "Color", ["White", "Black"])}
        <button
          className={"outline " + (advanced ? "selected" : "")}
          aria-expanded={advanced}
          onClick={() => toggle(!advanced)}
        >
          <SlidersHorizontal />
          Filters
        </button>
      </div>
      {(advanced || f.period === "Custom") && (
        <div className="extra row">
          {advanced && (
            <>
              {sel("opening", "Opening", openings)}
              {sel("rated", "Game type", ["Rated", "Unrated"])}
              {(["min", "max"] as const).map((k) => (
                <input
                  className="outline"
                  type="number"
                  aria-label={k + " rating"}
                  key={k}
                  placeholder={k === "min" ? "Min rating" : "Max rating"}
                  value={f[k]}
                  onChange={(e) => update(k, e.target.value)}
                />
              ))}
            </>
          )}
          {f.period === "Custom" && (
            <>
              <label>
                From{" "}
                <input
                  className="outline"
                  type="date"
                  max={f.to || today}
                  value={f.from}
                  onChange={(e) => update("from", e.target.value)}
                />
              </label>
              <label>
                To{" "}
                <input
                  className="outline"
                  type="date"
                  min={f.from}
                  max={today}
                  value={f.to}
                  onChange={(e) => update("to", e.target.value)}
                />
              </label>
            </>
          )}
        </div>
      )}
      {filters.length > 0 && (
        <div className="chips row">
          {filters.map(([k, v]) => (
            <button key={k} onClick={() => update(k as keyof typeof f, "")}>
              {["min", "max"].includes(k) ? k + " " : ""}
              {v}
              <X />
            </button>
          ))}
          <button onClick={() => set(defaultFilters)}>Clear all</button>
        </div>
      )}
      {!games.length && !loading && (
        <div className="empty panel">
          <h2>{filters.length ? "No matching games" : "No games available"}</h2>
          <button
            className="soft"
            onClick={filters.length ? () => set(defaultFilters) : show}
          >
            {filters.length ? "Clear filters" : "Import games"}
          </button>
        </div>
      )}
      {games.slice(0, limit).map((g, i) => {
        const day = date(g.time),
          d = new Date(g.time * 1000);
        return (
          <React.Fragment key={g.id}>
            {(!i || day !== date(games[i - 1].time)) && (
              <h3>
                {day === today
                  ? "Today"
                  : day === date(Date.now() / 1000 - 86400)
                    ? "Yesterday"
                    : d.toLocaleDateString("en-US", { weekday: "long" })}
                <span>
                  {d.toLocaleDateString("en-US", {
                    month: "short",
                    day: "numeric",
                    year: "numeric",
                  })}
                </span>
              </h3>
            )}
            <Card g={g} enter={enter} score={scores[g.id]} />
          </React.Fragment>
        );
      })}
      {limit < games.length && (
        <button className="outline more" onClick={() => more(limit + 20)}>
          Load more <ChevronDown />
        </button>
      )}
    </>
  );
}
