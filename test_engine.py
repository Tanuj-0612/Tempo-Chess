import unittest

import chess
import chess.engine

from engine import analyze, evaluation, position


class AnalysisTests(unittest.TestCase):
    def test_black_mates_in_one(self):
        board = position(chess.STARTING_FEN, ["f3", "e5", "g4"])
        report = analyze(board, depth=8)
        self.assertIn("Stockfish", report)
        self.assertIn("Best move: Qh4#", report)
        self.assertIn("Black mates in 1", report)

    def test_fen(self):
        board = position("7k/8/8/8/8/8/4q3/K3R3 w - - 0 1", [])
        self.assertIn("Best move: Rxe2", analyze(board, depth=8))

    def test_three_distinct_legal_moves(self):
        board = position(chess.STARTING_FEN, ["e4", "c5"])
        original = board.fen(), board.move_stack.copy()
        report = analyze(board, depth=8, lines=3)
        moves = [
            board.parse_san(row.split(": ")[1])
            for row in report.splitlines()
            if row.startswith(("Best move", "Alternative"))
        ]
        self.assertEqual(len(set(moves)), 3)
        self.assertEqual((board.fen(), board.move_stack), original)

    def test_white_perspective(self):
        score = chess.engine.PovScore(chess.engine.Cp(80), chess.BLACK)
        self.assertEqual(evaluation(score), "Evaluation (White): -0.80")
        mate = chess.engine.PovScore(chess.engine.Mate(-2), chess.BLACK)
        self.assertEqual(evaluation(mate), "White mates in 2")

    def test_finished_games(self):
        stalemate = chess.Board("7k/5Q2/6K1/8/8/8/8/8 b - - 0 1")
        mate = chess.Board("7k/6Q1/6K1/8/8/8/8/8 b - - 0 1")
        self.assertIn("stalemate", analyze(stalemate))
        self.assertIn("checkmate", analyze(mate))

    def test_invalid_input(self):
        with self.assertRaises(ValueError):
            position(chess.STARTING_FEN, ["e5"])
        with self.assertRaises(ValueError):
            analyze(chess.Board(), depth=0)
        with self.assertRaises(ValueError):
            analyze(chess.Board(), lines=0)
