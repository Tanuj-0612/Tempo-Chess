import time
import unittest
from contextlib import contextmanager
from unittest.mock import patch

import chess
import httpx
from fastapi.testclient import TestClient

import server
from library import DEMO, Library, describe, parse
from review import Engine, accuracy, chance, classify, review


def record(url="a"):
    return {
        "url": url,
        "end_time": int(time.time()),
        "white": {"username": "White", "result": "checkmated", "rating": 1300},
        "black": {"username": "Black", "result": "win", "rating": 1400},
        "pgn": "1. f3 e5 2. g4 Qh4# 0-1",
        "time_class": "rapid",
        "time_control": "600",
    }


@contextmanager
def session():
    with (
        patch.object(server, "state", server.Session()),
        TestClient(server.app) as client,
    ):
        yield client


class ImportTests(unittest.TestCase):
    def test_result_and_board(self):
        game = parse(record(), "white")
        self.assertEqual(game["result"], "Loss")
        self.assertEqual(game["count"], 2)
        self.assertEqual(parse(record(), "black")["result"], "Win")
        self.assertTrue(chess.Board(game["final"]).is_checkmate())
        draw = record()
        draw["white"]["result"] = "timevsinsufficient"
        draw["black"]["result"] = "insufficient"
        self.assertEqual(parse(draw, "white")["result"], "Draw")

    def test_opening_transposition_and_departure(self):
        board = chess.Board()
        for move in ["d4", "Nf6", "c4", "e6", "Nc3", "d5", "Bg5", "Be7"]:
            board.push_san(move)
        training = describe(chess.STARTING_FEN, board.move_stack)["training"]
        self.assertEqual(training["line"], "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7")
        self.assertIsNone(training["departure"])

        board.reset()
        for move in ["e4", "e5", "Nf3", "Nc6", "Bc4", "a5"]:
            board.push_san(move)
        exit_move = describe(chess.STARTING_FEN, board.move_stack)["training"][
            "departure"
        ]
        self.assertEqual((exit_move["ply"], exit_move["played"]), (5, "a5"))
        board.pop()
        moves = exit_move["line"].split()
        exercise = chess.Board()
        for san in moves[: exit_move["index"]]:
            exercise.push_san(san)
        self.assertEqual(board.fen(), exercise.fen())
        self.assertNotEqual(moves[exit_move["index"]], "a5")

    def test_replay(self):
        for line in ["e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O", "e4 c5 e5 d5 exd6"]:
            b = chess.Board()
            for token in line.split():
                b.push_san(token)
            self.assertEqual(
                describe(chess.STARTING_FEN, b.move_stack)["final"], b.fen()
            )
        start = "8/P7/8/8/8/8/2K5/5k2 w - - 0 1"
        self.assertTrue(
            describe(start, [chess.Move.from_uci("a7a8q")])["final"].startswith("Q")
        )
        for damaged in [dict(record(), pgn=""), dict(record(), rules="bughouse")]:
            self.assertIn("issue", parse(damaged, "white"))

    def test_archive_failure_and_retry(self):
        lib = Library("black", 0)
        calls = []

        def answer(req):
            path = req.url.path
            calls.append(path)
            if path == "/archives":
                return httpx.Response(200, json={"archives": ["2001/01", "2001/02"]})
            if path == "/2001/01" and calls.count(path) == 1:
                return httpx.Response(404)
            return httpx.Response(200, json={"games": [record(path), record(path)]})

        with httpx.Client(
            transport=httpx.MockTransport(answer), base_url="https://example.org/"
        ) as c:
            lib.download(c)
            self.assertEqual(len(lib.games), 1)
            self.assertIn("Partial", lib.error)
            lib.download(c)
            self.assertEqual(len(lib.games), 2)
            self.assertEqual(calls.count("/2001/02"), 1)

    def test_progressive_updates(self):
        with session() as c:
            lib = Library("black", 0, running=True)
            server.state.libraries["black"] = lib
            lib.merge([parse(record("a"), "black")])
            snapshot = c.get("/api/games?user=black").json()
            self.assertFalse(snapshot["append"])
            lib.merge([parse(record("a"), "black"), parse(record("b"), "black")])
            delta = c.get("/api/games?user=black&known=1").json()
            self.assertTrue(delta["append"])
            self.assertEqual([g["id"] for g in delta["games"]], ["b"])
            lib.running = False
            complete = c.get("/api/games?user=black&known=2").json()
            self.assertFalse(complete["append"])
            self.assertEqual(len(complete["games"]), 2)

    def test_reload_date_cutoffs_and_restart(self):
        lib = Library("black", 90)
        for i in [1, 31, 95, 400]:
            lib.merge(
                [
                    parse(
                        dict(record(str(i)), end_time=int(time.time()) - i * 86400),
                        "black",
                    )
                ]
            )
        with session() as c:
            server.state.libraries["black"] = lib
            for n, count in [(90, 2), (30, 1), (365, 3), (0, 4)]:
                lib.days = n
                response = c.get("/api/games?user=black").json()
                self.assertEqual(len(response["games"]), count)
            self.assertIsNone(server.state.live.worker)
            self.assertIsNone(server.state.reviewer.worker)
        with session() as c:
            self.assertEqual(c.get("/api/games?user=black").status_code, 404)
            self.assertEqual(
                c.post("/api/import", json={"user": "bad/url"}).status_code, 400
            )
            self.assertEqual(server.state.jobs, {})


class ReviewTests(unittest.TestCase):
    def test_all_ten_labels_and_precedence(self):
        cases = [
            (0, {"best": True}, "Best"),
            (1, {}, "Excellent"),
            (3, {}, "Good"),
            (8, {}, "Inaccuracy"),
            (12, {}, "Mistake"),
            (25, {}, "Blunder"),
            (0, {"book": True, "best": True}, "Book"),
            (0, {"brilliant": True, "great": True, "best": True}, "Brilliant"),
            (0, {"best": True, "great": True}, "Great"),
            (22, {"miss": True}, "Miss"),
            (31, {"book": True}, "Blunder"),
        ]
        for loss, options, label in cases:
            self.assertEqual(classify(loss, **options), label)
        self.assertAlmostEqual(accuracy(0), 100)
        self.assertGreater(accuracy(5), accuracy(20))
        self.assertAlmostEqual(chance(-30) + chance(30), 100)

    def test_review_exercise_uses_players_missed_book_move(self):
        worker = Engine()
        game = {"start": chess.STARTING_FEN, "moves": ["f3"], "color": "white"}
        best = {"san": "e4", "uci": "e2e4", "mate": None, "cp": 0}
        answer = {"san": "e5", "uci": "e7e5", "mate": None, "cp": -500}
        with patch.object(worker, "search", side_effect=[[best], [answer]] * 2):
            drill = review(game, worker, lambda n: None)["drill"]
            self.assertEqual(drill["line"].split()[drill["index"]], "e4")
            self.assertEqual(drill["grade"], "Blunder")
            game["color"] = "black"
            self.assertIsNone(review(game, worker, lambda n: None)["drill"])

    def test_tactical_review(self):
        worker = Engine()
        self.addCleanup(worker.close)
        g = parse(record(), "white")
        result = review(g, worker, lambda n: None)
        self.assertEqual(result["rows"][2]["grade"], "Blunder")
        self.assertIn("Qh4#", result["rows"][2]["explanation"])
        self.assertEqual(result["rows"][-1]["mate"], 0)
        self.assertLess(result["accuracy"]["white"], result["accuracy"]["black"])

    def test_engine_failure_and_duplicate_review(self):
        with session() as c:
            c.post("/api/import", json={"user": DEMO})
            with patch.dict("os.environ", STOCKFISH_PATH="/missing/tempo-stockfish"):
                response = c.post(
                    "/api/analyze", json={"start": chess.STARTING_FEN, "moves": []}
                )
                self.assertEqual(response.status_code, 503)
            url = "/api/review?user=%40sample&gid=sample-4"
            c.post(url, json={})
            c.post(url, json={})
            for _ in range(100):
                job = c.get(url).json()
                if job["status"] == "complete":
                    break
                time.sleep(0.1)
            self.assertEqual(job["status"], "complete")
            self.assertEqual(c.post(url, json={}).json(), job)
            self.assertEqual(len(server.state.jobs), 1)
            self.assertIsNone(server.state.live.worker)

    def test_only_legal_move(self):
        b = chess.Board("7k/8/5K2/8/8/8/7R/8 b - - 0 1")
        self.assertEqual(b.legal_moves.count(), 1)
        worker = Engine()
        self.addCleanup(worker.close)
        result = review({"start": b.fen(), "moves": ["Kg8"]}, worker, lambda n: None)
        self.assertEqual(result["rows"][0]["grade"], "Best")
