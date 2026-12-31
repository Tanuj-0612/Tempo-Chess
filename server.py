"""Tempo local HTTP service. One app process owns the current in-memory session."""

import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from itertools import islice
from pathlib import Path
from typing import Literal

import chess
import chess.engine
from fastapi import FastAPI, HTTPException
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.middleware.trustedhost import TrustedHostMiddleware

from engine import position
from library import DEMO, LINES, Library
from review import Engine, review


class Session:
    def __init__(self):
        self.lock = threading.RLock()
        self.imports = ThreadPoolExecutor(max_workers=1)
        self.queue = ThreadPoolExecutor(max_workers=1)
        self.live, self.reviewer = Engine(), Engine()
        self.libraries = {}
        self.current = DEMO
        self.jobs = {}

    def close(self):
        for lib in self.libraries.values():
            lib.cancelled.set()
        for job in self.jobs.values():
            job["stop"].set()
        self.queue.shutdown(cancel_futures=True)
        self.imports.shutdown(wait=False, cancel_futures=True)
        self.live.close()
        self.reviewer.close()


state = Session()


@asynccontextmanager
async def lifespan(app):
    yield
    state.close()


app = FastAPI(lifespan=lifespan)
app.add_middleware(
    TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"]
)


@app.middleware("http")
async def private_responses(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


class Import(BaseModel):
    user: str = ""
    days: Literal[0, 30, 90, 365] | None = None
    force: bool = False


@app.post("/api/import")
def sync(req: Import):
    with state.lock:
        user = req.user.strip().lower() or state.current
        if user != DEMO and not re.fullmatch("[a-z0-9_-]{1,50}", user):
            raise HTTPException(400, "Enter a Chess.com username, without a URL.")
        lib = state.libraries.setdefault(user, Library(user, 90))
        if lib.running and req.days is not None and req.days != lib.days:
            raise HTTPException(
                409, "Wait for this import to finish before changing its range."
            )
        state.current = user
        changed = req.days is not None and req.days != lib.days
        if req.days is not None:
            lib.days = req.days
        if not lib.running and (
            changed or req.force or lib.error or time.time() - lib.synced > 5
        ):
            lib.running, lib.progress, lib.error = True, "Checking games…", ""
            if user == DEMO:
                lib.sync()
            else:
                state.imports.submit(lib.sync)
        return dict(user=user)


@app.get("/api/openings")
def openings():
    return JSONResponse(LINES)


@app.get("/api/games")
def games(user: str, known: int = -1):
    lib = state.libraries.get(user)
    if not lib:
        raise HTTPException(404, "Session ended. Reload this page.")
    with lib.lock:
        cutoff = time.time() - lib.days * 86400 if lib.days else 0
        # Insertion order is stable for this library. Send only additions while
        # loading, then a complete view to reconcile corrections and date cutoffs.
        running = lib.running
        append = running and 0 <= known <= len(lib.games)
        listing = [
            {k: v for k, v in g.items() if k not in ("moves", "start")}
            for g in islice(lib.games.values(), known if append else 0, None)
            if g["time"] >= cutoff
        ]
        snapshot = dict(
            append=append,
            user=user,
            days=lib.days,
            games=listing,
            known=len(lib.games),
            running=running,
            error=lib.error,
            progress=lib.progress,
            synced=lib.synced,
        )
    return JSONResponse(snapshot)


def lookup(user, gid):
    lib = state.libraries.get(user)
    game = lib.games.get(gid) if lib else None
    if not game or not game.get("moves"):
        raise HTTPException(404, "Game unavailable. Refresh the library and try again.")
    return game


@app.get("/api/game")
def game(user: str, gid: str):
    return lookup(user, gid)


class Analysis(BaseModel):
    start: str = Field(max_length=150)
    moves: list[str] = Field(max_length=3000)


@app.post("/api/analyze")
def analyze(req: Analysis):
    try:
        board = position(req.start, req.moves)
        return state.live.search(board, 15, 3)
    except ValueError:
        raise HTTPException(400, "Invalid position or moves.")
    except (OSError, chess.engine.EngineError, TimeoutError):
        raise HTTPException(
            503, "Stockfish unavailable. Check the installation and try again."
        )


def jobkey(game):
    return (game["id"], game["start"], tuple(game["moves"]))


def run(job, g):
    def progress(n):
        if job["stop"].is_set():
            raise InterruptedError()
        job["done"] = n

    try:
        progress(0)
        job["status"] = "running"
        result = review(g, state.reviewer, progress)
        with state.lock:
            progress(len(g["moves"]))
            job.update(status="complete", result=result)
    except InterruptedError:
        job["status"] = "cancelled"
    except Exception as err:
        job.update(
            status="failed",
            error="Stockfish unavailable. Check the installation and retry."
            if isinstance(err, (OSError, chess.engine.EngineError))
            else "Review failed. Please retry.",
        )


def public(job):
    return {k: v for k, v in job.items() if k != "stop"}


@app.get("/api/review")
def status(user: str, gid: str):
    with state.lock:
        return public(state.jobs.get(jobkey(lookup(user, gid)), dict(status="idle")))


@app.post("/api/review")
def start(user: str, gid: str, cancel: bool = False):
    g = lookup(user, gid)
    k = jobkey(g)
    with state.lock:
        job = state.jobs.get(k)
        if cancel:
            if job and job["status"] in ("queued", "running"):
                job["stop"].set()
                job["status"] = "cancelled"
        elif not job or job["status"] in ("cancelled", "failed"):
            job = dict(
                status="queued", done=0, total=len(g["moves"]), stop=threading.Event()
            )
            state.jobs[k] = job
            state.queue.submit(run, job, g)
        return public(job or dict(status="idle"))


@app.get("/api/reviewed")
def reviewed(user: str):
    lib = state.libraries.get(user)
    with state.lock:
        return {
            k[0]: {
                **j["result"]["accuracy"],
                "drill": j["result"].get("drill"),
                "blunders": sum(
                    row["grade"] == "Blunder"
                    and row["color"] == lib.games[k[0]]["color"]
                    for row in j["result"]["rows"]
                ),
            }
            for k, j in state.jobs.items()
            if lib
            and k[0] in lib.games
            and k == jobkey(lib.games[k[0]])
            and j["status"] == "complete"
        }


dist = Path(__file__).with_name("dist")
if dist.exists():
    app.mount("/", StaticFiles(directory=dist, html=True))
