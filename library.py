"""Public game history, replay and the in-process library. No disk cache."""

import csv
import io
import logging
import re
import threading
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import chess
import chess.pgn
import httpx


def key(board):
    return " ".join(board.fen().split()[:4])


def catalog():
    names, book, lines, replies = {}, set(), [], {}
    initial = key(chess.Board())
    for path in sorted(Path(__file__).with_name("data").glob("*.tsv")):
        with path.open(encoding="utf8") as f:
            for row in csv.DictReader(f, delimiter="\t"):
                b = chess.Board()
                sans = [t for t in row["pgn"].split() if not t.endswith(".")]
                line = " ".join(sans)
                pos = initial
                for ply, san in enumerate(sans):
                    # Keep the shortest exercise for each continuation at a position.
                    choices = replies.setdefault(pos, {})
                    if san not in choices or len(sans) < choices[san]["length"]:
                        choices[san] = {"line": line, "index": ply, "length": len(sans)}
                    b.push_san(san)
                    pos = key(b)
                    book.add(pos)
                names[pos] = (row["name"], row["eco"], line)
                lines.append(
                    {
                        "name": row["name"],
                        "eco": row["eco"],
                        "id": line,
                        "final": b.fen(),
                        "last": b.peek().uci(),
                    }
                )
    return names, book, lines, replies


OPENINGS, BOOK, LINES, REPLIES = catalog()


def exercise(pos, ply, played, best=None):
    choices = REPLIES.get(pos, {})
    choice = (
        choices.get(best)
        if best
        else min(choices.values(), key=lambda c: c["length"], default=None)
    )
    return {
        "ply": ply,
        "played": played,
        "line": choice["line"] if choice else None,
        "index": choice["index"] if choice else None,
    }


RESULTS = {
    "checkmated": "Checkmate",
    "timeout": "Timeout",
    "resigned": "Resignation",
    "stalemate": "Stalemate",
    "repetition": "Repetition",
    "agreed": "Agreement",
    "insufficient": "Insufficient material",
    "timevsinsufficient": "Time vs. insufficient material",
    "50move": "50-move rule",
    "abandoned": "Abandonment",
    "lose": "Loss",
}
DEMO = "@sample"


def describe(start, moves):
    b = chess.Board(start)
    if not b.is_valid():
        raise ValueError("Invalid initial board")
    name, eco, line = "Unclassified", "", None
    pos, departure = key(b), None
    sans = []
    for i, m in enumerate(moves):
        if not m or not b.is_legal(m):
            raise ValueError("Invalid move")
        sans.append(b.san(m))
        b.push(m)
        if i < 50:
            previous, pos = pos, key(b)
            name, eco, line = OPENINGS.get(pos, (name, eco, line))
            if pos in BOOK:
                departure = None
            elif previous in BOOK:
                departure = exercise(previous, i, sans[-1])
    if not sans:
        raise ValueError("Empty game")
    return {
        "start": start,
        "moves": sans,
        "final": b.fen(),
        "opening": name,
        "training": {"line": line, "departure": departure},
        "eco": eco,
        "count": b.fullmove_number - int(b.turn == chess.WHITE),
        "last": b.peek().uci(),
    }


def parse(raw, user):
    white, black = raw["white"], raw["black"]
    color = "white" if white["username"].lower() == user else "black"
    if raw[color]["username"].lower() != user:
        raise ValueError("Player mismatch")
    us, them = (white, black) if color == "white" else (black, white)
    result = (
        "Win"
        if us["result"] == "win"
        else "Loss"
        if them["result"] == "win"
        else "Draw"
    )
    end = them["result"] if result == "Win" else us["result"]
    game = dict(
        id=raw["url"],
        time=raw["end_time"],
        color=color,
        result=result,
        white=white["username"],
        black=black["username"],
        wr=white.get("rating"),
        br=black.get("rating"),
        speed=raw.get("time_class", "daily").capitalize(),
        clock=raw.get("time_control", "-"),
        rated=raw.get("rated", False),
        reason=RESULTS.get(end, end.capitalize()),
        moves=[],
        opening="Unclassified",
        eco="",
        count=None,
        final=None,
    )
    if raw.get("rules", "chess") != "chess":
        return dict(
            game, issue="Unsupported variant", opening=raw["rules"].capitalize()
        )
    try:
        pgn = chess.pgn.read_game(io.StringIO(raw.get("pgn") or ""))
        if not pgn or pgn.errors:
            raise ValueError("Unreadable PGN")
        game.update(describe(pgn.board().fen(), pgn.mainline_moves()))
    except (ValueError, IndexError, AssertionError, TypeError):
        game["issue"] = "Move record unavailable"
    return game


def get_json(client, path):
    for delay in [0, 1, 3]:
        if delay:
            time.sleep(delay)
        try:
            r = client.get(path)
            if r.status_code == 404:
                raise LookupError("No archive found. Check the Chess.com username.")
            if r.status_code == 429:
                raise LookupError("Chess.com is busy. Wait a minute and refresh.")
            if r.status_code == 403:
                raise LookupError("Chess.com declined this request. Try again later.")
            r.raise_for_status()
            return r.json()
        except (httpx.HTTPError, ValueError):
            continue
    raise LookupError("Could not reach Chess.com. Check your connection and retry.")


@dataclass
class Library:
    user: str
    days: int
    games: dict = field(default_factory=dict)
    complete: set = field(default_factory=set)
    running: bool = False
    error: str = ""
    progress: str = ""
    synced: float = 0
    cancelled: threading.Event = field(default_factory=threading.Event)
    lock: threading.RLock = field(default_factory=threading.RLock)

    def merge(self, games):
        with self.lock:
            for game in games:
                self.games[game["id"]] = game

    def sync(self):
        try:
            if self.user == DEMO:
                from sample import sample_games

                if not self.games:
                    self.merge(sample_games())
            else:
                with httpx.Client(
                    base_url=f"https://api.chess.com/pub/player/{self.user}/games/",
                    timeout=20,
                    headers={"User-Agent": "TempoChess/1.0 (local analysis client)"},
                ) as client:
                    self.download(client)
            self.synced = time.time()
        except LookupError as error:
            self.error = str(error)
        except Exception:
            logging.exception("Archive import failed")
            self.error = "Could not read the archive. Try refreshing."
        finally:
            self.running = False

    def download(self, client):
        cutoff = time.time() - 86400 * self.days if self.days else 0
        month = lambda t: datetime.fromtimestamp(t, timezone.utc).strftime("%Y/%m")
        archives = get_json(client, "archives")["archives"]
        months = sorted(
            {
                url[-7:]
                for url in archives
                if re.fullmatch(r"\d{4}/\d\d", url[-7:]) and url[-7:] >= month(cutoff)
            },
            reverse=True,
        )
        failed, skipped = [], 0
        for i, m in enumerate(months):
            if self.cancelled.is_set():
                return
            if m in self.complete:
                continue
            self.progress = f"Importing {m} · {i + 1} of {len(months)}"
            try:
                records = get_json(client, m)["games"]
            except LookupError as error:
                if "busy" in str(error) or "declined" in str(error) or not i:
                    raise
                failed.append(m)
                if len(failed) >= 3:
                    break
                continue
            batch = []
            for record in sorted(
                records, key=lambda g: g.get("end_time", 0), reverse=True
            ):
                if self.cancelled.is_set():
                    return
                try:
                    old = self.games.get(record["url"])
                    if old and not old.get("issue"):
                        continue
                    batch.append(parse(record, self.user))
                except (ValueError, KeyError, TypeError, IndexError):
                    skipped += 1
                if len(batch) >= 40:
                    self.merge(batch)
                    batch = []
            self.merge(batch)
            if m < month(time.time() - 2 * 86400):
                self.complete.add(m)
        if failed:
            self.error = "Partial import. Refresh to retry " + ", ".join(failed) + "."
        if skipped:
            self.error += f" {skipped} incomplete records skipped."
