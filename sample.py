"""Generated practice positions for the clearly marked sample library."""

import random
import time

import chess

from library import describe

LINES = [
    "e4 c5 Nf3 d6 d4 cxd4 Nxd4 Nf6 Nc3 a6 Be3 e5 Nb3 Be7 f3 O-O Qd2 Be6",
    "e4 e5 Nf3 Nc6 Bc4 Bc5 c3 Nf6 d4 exd4 cxd4 Bb4+ Bd2 Bxd2+ Nbxd2 d5 exd5 Nxd5",
    "d4 d5 c4 e6 Nc3 Nf6 Bg5 Be7 e3 O-O Nf3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7",
    "e4 e5 Nf3 Nc6 Bb5 a6 Ba4 Nf6 O-O Be7 Re1 b5 Bb3 d6 c3 O-O h3 Nb8",
    "e4 c6 d4 d5 Nc3 dxe4 Nxe4 Bf5 Ng3 Bg6 h4 h6 Nf3 Nd7 h5 Bh7 Bd3 Bxd3",
    "e4 e5 Nf3 d6 Bc4 Bg4 Nc3 g6 Nxe5 Bxd1 Bxf7+ Ke7 Nd5#",
    "f3 e5 g4 Qh4#",
]
PLAYERS = [
    "KnightOwl",
    "RookRunner",
    "EndgameAce",
    "PawnStorm",
    "QuietBishop",
    "BlitzFox",
    "CastleKing",
    "OpenFile",
    "QueenSide",
    "AlphaKnight",
]


def sample_games():
    for i in range(48):
        rng = random.Random(i + 100)
        line = (
            [0, 1, 2, 3, 4, 0, 1, 0, 2, 3, 1, 0][i % 12] if i not in (3, 4) else i + 2
        )
        board = chess.Board()
        for san in LINES[line].split():
            board.push_san(san)
        for _ in range(rng.randint(12, 50)):
            if board.is_game_over():
                break
            moves = list(board.legal_moves)
            board.push(
                rng.choices(
                    moves, weights=[5 if board.is_capture(m) else 1 for m in moves]
                )[0]
            )
        color = "white" if i % 3 != 1 else "black"
        us = ("Demo", 1524 - i * 2)
        them = (PLAYERS[i % len(PLAYERS)], rng.randint(1360, 1670))
        (w, wr), (b, br) = (us, them) if color == "white" else (them, us)
        result = [
            "Win",
            "Loss",
            "Draw",
            "Win",
            "Win",
            "Loss",
            "Win",
            "Loss",
            "Win",
            "Win",
            "Loss",
        ][i % 11]
        reason = (
            "Agreement"
            if result == "Draw"
            else "Resignation"
            if i % 3 != 1
            else "Timeout"
        )
        if board.is_game_over():
            result = (
                "Draw"
                if not board.is_checkmate()
                else ("Win" if board.turn != (color == "white") else "Loss")
            )
            reason = "Checkmate" if board.is_checkmate() else "Draw"
        speed, clock = [
            ("Rapid", "600"),
            ("Blitz", "180+2"),
            ("Rapid", "900+10"),
            ("Bullet", "60"),
        ][i % 4]
        yield dict(
            id=f"sample-{i}",
            time=int(time.time()) - 1200 - i % 4 * 2880 - (i // 4) ** 2 * 44000,
            white=w,
            black=b,
            wr=wr,
            br=br,
            color=color,
            result=result,
            reason=reason,
            speed=speed,
            clock=clock,
            rated=i % 6 != 5,
            **describe(chess.STARTING_FEN, board.move_stack),
        )
