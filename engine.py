"""Analyze a chess position with a local Stockfish process."""

import argparse
import os

import chess
import chess.engine


def position(fen: str, moves: list[str]) -> chess.Board:
    board = chess.Board(fen)
    if not board.is_valid():
        raise ValueError("invalid starting position")
    for token in moves:
        if board.is_game_over():
            raise ValueError(f"cannot play {token} after the game ended")
        move = board.parse_san(token)
        if not move:
            raise ValueError("passing a turn is illegal")
        board.push(move)
    return board


def evaluation(score: chess.engine.PovScore) -> str:
    white = score.white()
    mate = white.mate()
    if mate is not None:
        winner = "White" if mate > 0 else "Black"
        return f"{winner} mates in {abs(mate)}"
    return f"Evaluation (White): {white.score() / 100:+.2f}"


def analyze(board: chess.Board, depth: int = 16, lines: int = 1) -> str:
    outcome = board.outcome()
    if outcome:
        reason = outcome.termination.name.lower().replace("_", " ")
        return f"Game over: {reason} ({outcome.result()})"

    if depth < 1 or lines < 1:
        raise ValueError("depth and lines must be positive")
    path = os.environ.get("STOCKFISH_PATH", "stockfish")
    with chess.engine.SimpleEngine.popen_uci(path) as engine:
        results = engine.analyse(
            board,
            chess.engine.Limit(depth=depth),
            multipv=min(lines, board.legal_moves.count()),
        )
        output = [f"{engine.id['name']} | Depth {results[0]['depth']}"]

    for rank, result in enumerate(results, start=1):
        pv = result["pv"]
        label = "Best move" if rank == 1 else f"Alternative {rank - 1}"
        output.extend(
            [
                f"{label}: {board.san(pv[0])}",
                evaluation(result["score"]),
                f"Line: {board.variation_san(pv)}",
            ]
        )
    return "\n".join(output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--fen", default=chess.STARTING_FEN, help="starting position")
    parser.add_argument(
        "--depth", type=int, default=16, help="search depth (default 16)"
    )
    parser.add_argument(
        "--lines", type=int, default=1, help="number of candidate moves"
    )
    parser.add_argument(
        "moves", nargs="*", help="moves in algebraic notation, e.g. e4 e5 Nf3"
    )
    args = parser.parse_args()
    try:
        board = position(args.fen, args.moves)
        print(analyze(board, args.depth, args.lines))
    except FileNotFoundError:
        parser.error(
            "Stockfish not found. Install it or set STOCKFISH_PATH to its executable."
        )
    except (ValueError, OSError, chess.engine.EngineError) as error:
        parser.error(str(error))


if __name__ == "__main__":
    main()
