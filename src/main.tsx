import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import {
  LayoutGrid,
  BookOpen,
  ChartNoAxesCombined,
  ChevronDown,
  X,
  UserRound,
  DatabaseZap,
  Check,
  Download,
  Grid2x2,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource-variable/manrope";
import "./style.css";
import { Game, Library, sample } from "./model";
import { download } from "./archive";
import { samples } from "./catalog";
import { EnginePicker } from "./EnginePicker";
import {
  restored,
  storageMessage,
  subscribe,
  saveLibrary,
  scoresFor,
} from "./session";
import Dashboard from "./Dashboard";
import Openings from "./Openings";
import Studio from "./Studio";
import { Chess } from "chess.js";

const blank = {
  id: "",
  white: "White",
  black: "Black",
  color: "white",
  moves: [],
  start: new Chess().fen(),
  opening: "Free analysis",
} as unknown as Game;
const empty: Library = {
  user: "",
  games: [],
  days: 90,
  running: false,
  known: -1,
  synced: 0,
  progress: "",
  error: "",
};
const spans = [
  [30, "30 days"],
  [90, "90 days"],
  [365, "1 year"],
  [0, "All time"],
] as const;

function ImportBox({
  lib,
  onClose,
  onSubmit,
}: {
  lib: Library;
  onClose: () => void;
  onSubmit: (u: string, d: number) => void;
}) {
  const [name, setName] = useState(lib.user === sample ? "" : lib.user);
  const [days, setDays] = useState(lib.days);
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={onClose}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim()) onSubmit(name.trim(), days);
        }}
      >
        <div className="row spread">
          <h2>Import games</h2>
          <button
            className="icon"
            type="button"
            aria-label="Close"
            onClick={onClose}
          >
            <X />
          </button>
        </div>
        <p>Load public games from Chess.com. No sign-in needed.</p>
        <label htmlFor="username">Chess.com username</label>
        <div className="field">
          <UserRound />
          <input
            id="username"
            autoFocus
            required
            placeholder="Enter username"
            maxLength={50}
            pattern="[A-Za-z0-9_\-]+"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <label>Game history</label>
        <div className="range">
          {spans.map(([d, l]) => (
            <button
              type="button"
              key={d}
              className={days === d ? "picked" : ""}
              onClick={() => setDays(d)}
            >
              {l}
            </button>
          ))}
        </div>
        <p className="row note">
          <DatabaseZap />
          Games and reviews stay in this tab. Opening progress stays in this
          browser.
        </p>
        <button className="primary wide" disabled={!name.trim()}>
          <Download />
          Import games
        </button>
      </form>
    </dialog>
  );
}
function App() {
  const [lib, setLib] = useState(restored ?? empty),
    [modal, show] = useState(false),
    [menu, openMenu] = useState(false);
  const [scores, setScores] = useState(() => scoresFor(lib));
  const storageWarning = useSyncExternalStore(subscribe, storageMessage);
  useEffect(() => subscribe(() => setScores(scoresFor(lib))), [lib]);
  const [openings, setOpenings] = useState(location.hash === "#openings");
  const [catalogVisit, revisit] = useState(0);
  const [openingTab, openingSection] = useState(0);
  useEffect(() => {
    const navigate = () => {
      setOpenings(location.hash === "#openings");
      setStudio(null);
      window.scrollTo(0, 0);
    };
    window.addEventListener("hashchange", navigate);
    return () => window.removeEventListener("hashchange", navigate);
  }, []);
  function leaveOpenings() {
    if (location.hash === "#openings")
      history.pushState(null, "", location.pathname + location.search);
    setOpenings(false);
  }
  const [studio, setStudio] = useState<{ game: Game; review: boolean } | null>(
    null,
  );
  const [loading, setLoading] = useState(false);
  const request = useRef<AbortController | null>(null),
    scroll = useRef(0);
  async function load(user = sample, days = 90, automatic = false) {
    request.current?.abort();
    const control = new AbortController();
    request.current = control;
    user = user.toLowerCase();
    show(false);
    openMenu(false);
    setLoading(true);
    let current: Library = {
      ...empty,
      user,
      days,
      games: user === lib.user && days === lib.days ? lib.games : [],
      running: true,
      progress: "Checking games…",
    };
    setLib(current);
    setScores(scoresFor(current));
    try {
      const games =
        user === sample
          ? await samples()
          : await download(
              user,
              days,
              current.games,
              control.signal,
              (games, progress) => {
                if (control.signal.aborted) return;
                current = { ...current, games, progress };
                setLib(current);
              },
              automatic ? lib.synced : 0,
            );
      current = { ...current, games, synced: Date.now() / 1000 };
    } catch (e) {
      current = { ...current, error: (e as Error).message };
    }
    if (control.signal.aborted) return;
    current = {
      ...current,
      known: current.games.length,
      running: false,
      progress: "",
    };
    setLib(current);
    setScores(scoresFor(current));
    setLoading(false);
    if (!current.error) saveLibrary(current);
  }
  useEffect(() => {
    if (!restored) void load();
    return () => request.current?.abort();
  }, []);
  useEffect(() => {
    if (loading || studio || !lib.user || lib.user === sample || lib.error)
      return;
    const refresh = () => {
      if (!document.hidden && Date.now() / 1000 - lib.synced >= 300)
        void load(lib.user, lib.days, true);
    };
    const timer = setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [lib, studio, loading]);
  useEffect(() => {
    const close = () => openMenu(false);
    window.addEventListener("click", close);
    return () => window.removeEventListener("click", close);
  }, []);
  const back = () => {
    leaveOpenings();
    if (studio) {
      setStudio(null);

      requestAnimationFrame(() => window.scrollTo(0, scroll.current));
    } else window.scrollTo(0, 0);
  };
  const enter = (game: Game, review: boolean) => {
    if (!studio) scroll.current = window.scrollY;
    leaveOpenings();
    setStudio({ game, review });
    window.scrollTo(0, 0);
  };
  const demo = lib.user === sample;
  return (
    <>
      <header>
        <div className="shell row">
          <button className="brand" onClick={back}>
            <svg
              viewBox="0 0 42 44"
              width="36"
              height="38"
              fill="currentColor"
              aria-hidden="true"
            >
              <path d="M12 3l9 4C33 7 39 19 37 34H12c1-6 8-10 11-16l-9 6-7 1-4-6 10-11z" />
              <path
                fill="#141519"
                d="m11 15 6-3-2 4zm13-5q10 2 10 18l-4-6q0-7-6-12"
              />
              <path d="M9 37h29l2 5H7z" />
            </svg>
            Tempo
          </button>
          <nav>
            <button
              className={
                !openings && (!studio || studio.game.id) ? "active" : ""
              }
              onClick={back}
            >
              <LayoutGrid />
              Games
            </button>
            <button
              className={openings ? "active" : ""}
              onClick={() => {
                openingSection(0);
                if (openings) revisit((x) => x + 1);
                else location.hash = "openings";
                window.scrollTo(0, 0);
              }}
            >
              <BookOpen /> Openings
            </button>
            <button
              className={studio && !studio.game.id ? "active" : ""}
              onClick={() => enter(blank, false)}
            >
              <ChartNoAxesCombined />
              Analysis board
            </button>
          </nav>
          <EnginePicker />
          <div className="account">
            <button
              onClick={(e) => {
                e.stopPropagation();
                openMenu(!menu);
              }}
              aria-expanded={menu}
              aria-label="Player menu"
            >
              <span className="avatar">
                {demo ? <UserRound /> : lib.user[0]?.toUpperCase()}
              </span>
              <span>{demo ? "Sample games" : lib.user || "Player"}</span>
              <ChevronDown size={15} />
            </button>
            {menu && (
              <div className="menu">
                <button
                  onClick={() => {
                    back();
                    show(true);
                  }}
                >
                  <Download />
                  Import from Chess.com
                </button>
                <button
                  onClick={() => {
                    back();
                    load(sample, 90);
                  }}
                >
                  <Grid2x2 />
                  Sample games{demo && <Check />}
                </button>
                <div className="engineLinks">
                  Stockfish.js 19.0.2
                  <div>
                    <a
                      href="generated/GPL-3.0.txt"
                      target="_blank"
                      rel="noreferrer"
                    >
                      GPL v3
                    </a>{" "}
                    ·{" "}
                    <a
                      href="https://github.com/nmrugg/stockfish.js/tree/v19.0.2"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Source code
                    </a>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <main className="shell">
        {storageWarning && (
          <div role="alert" className="notice">
            {storageWarning}
          </div>
        )}
        {openings && (
          <Openings
            key={lib.user + ":" + catalogVisit}
            lib={lib}
            scores={scores}
            tab={openingTab}
            setTab={openingSection}
            importGames={() => show(true)}
          />
        )}
        <div hidden={!!studio || openings}>
          <Dashboard
            key={lib.user}
            lib={lib}
            scores={scores}
            loading={loading}
            enter={enter}
            refresh={() => load(lib.user, lib.days)}
            show={() => show(true)}
          />
        </div>
        {studio && (
          <Studio
            key={studio.game.id}
            user={lib.user}
            game={studio.game}
            initial={studio.review}
            back={back}
          />
        )}
      </main>
      {modal && (
        <ImportBox lib={lib} onClose={() => show(false)} onSubmit={load} />
      )}
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
