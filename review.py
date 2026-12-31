"""Local Stockfish analysis. Scores are White's; grades use the mover's view."""

import math
import os
import statistics
import threading

import chess
import chess.engine

from library import BOOK, exercise, key

VALUE = [0, 1, 3, 3, 5, 9, 0]


class Engine:
    """Serialize commands within one role. Live analysis has its own worker."""

    def __init__(self):
        self.lock = threading.Lock()
        self.worker = None

    def close(self):
        with self.lock:
            if self.worker:
                self.worker.close()
                self.worker = None

    def search(self, b, depth, lines=1, choices=None):
        end = b.outcome()
        if end:
            return [
                dict(
                    cp=0 if end.winner is None else 10000 if end.winner else -10000,
                    mate=0 if end.winner is not None else None,
                    san="",
                    uci="",
                    pv=[],
                )
            ]
        with self.lock:
            if not self.worker:
                self.worker = chess.engine.SimpleEngine.popen_uci(
                    os.getenv("STOCKFISH_PATH", "stockfish"), setpgrp=True
                )
            try:
                info = self.worker.analyse(
                    b,
                    chess.engine.Limit(depth=depth, time=1.2),
                    multipv=lines,
                    root_moves=choices,
                )
                return [line(b, item) for item in info]
            except Exception:
                self.worker.close()
                self.worker = None
                raise


def line(b, item):
    score = item["score"].white()
    pv = item["pv"][:10]
    return dict(
        cp=score.score(mate_score=10000),
        mate=score.mate(),
        san=b.san(pv[0]),
        uci=pv[0].uci(),
        pv=[m.uci() for m in pv],
        text=b.variation_san(pv),
        depth=item["depth"],
    )


def chance(cp):
    return 100 / (1 + math.exp(-0.00368208 * cp))


def accuracy(loss):
    if loss <= 0:
        return 100.0
    return min(100, max(0, 103.1668 * math.exp(-0.04354 * loss) - 3.1669))


def classify(loss, best=False, book=False, brilliant=False, great=False, miss=False):
    if book and loss <= 2:
        return "Book"
    if brilliant and loss <= 2:
        return "Brilliant"
    if great and best:
        return "Great"
    if miss and loss >= 10:
        return "Miss"
    if best:
        return "Best"
    return next(
        name
        for cutoff, name in [
            (2, "Excellent"),
            (5, "Good"),
            (10, "Inaccuracy"),
            (20, "Mistake"),
            (101, "Blunder"),
        ]
        if loss <= cutoff
    )


def sacrifice(b, move, after, worker, sign, expected):
    """Check that accepting the offer really costs material and remains sound."""
    if b.piece_type_at(move.from_square) in (chess.KING, chess.PAWN) or b.is_check():
        return False
    price = VALUE[b.piece_type_at(move.from_square)]
    gain = VALUE[b.piece_type_at(move.to_square) or 0]
    if price <= gain or not 47 <= expected <= 90:
        return False
    for capture in after.generate_legal_captures():
        if capture.to_square != move.to_square:
            continue
        taken = after.copy()
        taken.push(capture)
        if any(
            m.to_square == move.to_square
            and gain + VALUE[after.piece_type_at(capture.from_square)] >= price
            for m in taken.generate_legal_captures()
        ):
            continue
        accept = worker.search(after, 15, choices=[capture])[0]
        if chance(sign * accept["cp"]) >= expected - 3:
            return True
    return False


def explain(before, after, move, top, response, grade, loss):
    if after.is_checkmate():
        return "Checkmate. The king is in check and has no legal escape."
    if after.is_game_over():
        return (
            "The position is drawn by "
            + after.outcome().termination.name.lower().replace("_", " ")
            + "."
        )
    if grade == "Book":
        return "This position appears in the opening catalog."
    if grade == "Brilliant":
        return "A sound sacrifice. Even if the opponent takes the piece, Stockfish sees compensation."
    if grade == "Great":
        return "This was the only move Stockfish found that kept the advantage or held the position."
    if grade == "Miss":
        return f"The previous move gave you a winning chance. {top['san']} would have kept it."
    if grade == "Best":
        if before.legal_moves.count() == 1:
            return "The only legal move in this position."
        if after.is_check():
            return "Stockfish’s first choice. It gives check."
        return "Stockfish’s first choice."
    if loss < 5:
        return f"A playable move. Stockfish slightly prefers {top['san']}."
    reply = chess.Move.from_uci(response["uci"])
    test = after.copy()
    test.push(reply)
    if test.is_checkmate():
        return f"This allows {response['san']}, checkmate in one. Try {top['san']} instead."
    if top["mate"] == (1 if before.turn else -1):
        return f"There was a checkmate in one with {top['san']}."
    if after.is_capture(reply) and not after.is_en_passant(reply):
        piece = chess.piece_name(after.piece_type_at(reply.to_square))
        if not any(
            m.to_square == reply.to_square for m in test.generate_legal_captures()
        ):
            return f"{response['san']} can take the {piece} on {chess.square_name(reply.to_square)} without an immediate recapture."
    return f"Estimated winning chances fell by {loss:.0f} percentage points. Compare {top['san']} with the game move."


def game_accuracy(rows, color):
    # Lichess-style move accuracy, with a volatility-weighted mean and a harmonic mean.
    chances = [chance(row["before"]) for row in rows] + [chance(rows[-1]["after"])]
    width = max(2, min(8, len(rows) // 10))
    values, weights = [], []
    for i, row in enumerate(rows):
        if row["color"] == color:
            values.append(accuracy(row["loss"]))
            window = chances[max(0, i + 2 - width) : max(width, i + 2)]
            weights.append(min(12, max(0.5, statistics.pstdev(window))))
    if not values:
        return None
    weighted = sum(v * w for v, w in zip(values, weights)) / sum(weights)
    return round((weighted + statistics.harmonic_mean(values)) / 2, 1)


def review(game, worker, progress):
    board = chess.Board(game["start"])
    rows = []
    drill = None
    current = worker.search(board, 12, 2)
    in_book = True
    for i, san in enumerate(game["moves"]):
        progress(i)
        if board.is_game_over():
            raise ValueError("Moves after game end")
        move = board.parse_san(san)
        after = board.copy()
        after.push(move)
        following = worker.search(after, 12, 2)
        top, response = current[0], following[0]
        sign = 1 if board.turn else -1
        expected = chance(sign * top["cp"])
        played = chance(sign * response["cp"])
        best = top["uci"] == move.uci()
        loss = 0 if best else max(0, expected - played)
        in_book = in_book and i < 40 and key(after) in BOOK and loss <= 2
        great = brilliant = False
        if not in_book and loss <= 2 and len(current) > 1 and not after.is_game_over():
            if (
                best
                and expected >= 43
                and expected - chance(sign * current[1]["cp"]) >= 15
            ):
                check = worker.search(board, 15, 2)
                great = (
                    len(check) > 1
                    and check[0]["uci"] == move.uci()
                    and chance(sign * check[0]["cp"]) - chance(sign * check[1]["cp"])
                    >= 15
                )
            brilliant = sacrifice(board, move, after, worker, sign, expected)
        miss = bool(rows and rows[-1]["loss"] >= 10 and expected >= 75 and played < 65)
        grade = classify(loss, best, in_book, brilliant, great, miss)
        if (
            not drill
            and i < 40
            and grade in ("Mistake", "Blunder", "Miss")
            and game.get("color") == ("white" if board.turn else "black")
        ):
            candidate = exercise(key(board), i, san, top["san"])
            if candidate["line"]:
                drill = dict(**candidate, grade=grade)
        rows.append(
            {
                "san": san,
                "color": "white" if board.turn else "black",
                "grade": grade,
                "best": top,
                "before": top["cp"],
                "after": response["cp"],
                "mate": response["mate"],
                "loss": round(loss, 3),
                "explanation": explain(board, after, move, top, response, grade, loss),
            }
        )
        current, board = following, after
    progress(len(rows))
    return {
        "rows": rows,
        "drill": drill,
        "accuracy": {c: game_accuracy(rows, c) for c in ("white", "black")},
    }
