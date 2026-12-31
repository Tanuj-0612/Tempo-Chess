# Tempo

Tempo is a local chess dashboard for macOS. Import public Chess.com games, filter your history, review key moments, or explore positions with Stockfish 19.

## Open the app

In this configured project, run `npm start` and open [Tempo](http://127.0.0.1:8765). Use Control-C in the terminal running the server to stop it.

For a new installation use Homebrew, Python 3.11–3.15 and Node.js 22.12 or newer.

```sh
brew install stockfish
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci
npm run build
npm start
```

If Stockfish is outside your PATH, set `STOCKFISH_PATH` to the executable's absolute path. The Python service serves the compiled UI and the API together. Rebuild after UI changes. For live UI development run `npm run dev` in a second terminal with the backend running.

## First session

1. The initial library contains generated **Sample games**. They demonstrate the interface and do not represent real players or actual competitive results. Select **Import games**, enter a Chess.com username and choose 30 days, 90 days, one year or all time. Use the player menu to switch back to the examples.
2. The newest archives load first. Refresh checks for new results. Chess.com can cache its public data, so new games can take time to appear. All time may take several minutes and significant memory for a large account. Keep the server running until the import finishes.
3. Filter by opponent, period, speed, result, color, opening, opponent rating or rated status. Both summaries count all matching games, including those below **Load more**. Each opening bar shows wins, draws and losses in order. Select the opening to filter the list.
4. Select **Game Review** for a full review. Select a point on the graph, a move or a grade. Try a mistake again, reveal a suggestion or select **Explain**. The app can cancel and retry a review. One full review runs at a time.
5. **Analysis** opens the selected game for exploration. Use arrows or the controls to step through moves. Click a piece and destination or drag to try a move. Choose a promotion piece when prompted. Select a line to follow it, then **Return to game** to discard the variation. The top navigation also offers a standalone analysis board.

## Opening trainer

Open [Openings](http://127.0.0.1:8765/#openings) to search 3,865 local lines by name, ECO code or moves. The ten **Guided lessons** include notes for every move, a middlegame plan and a tactical warning. Other lines offer the same board and drills with arrows in Learn mode. Their difficulty labels estimate the length of the sequence.

- **Learn** shows the next move and plays the other side automatically. Select a piece and a destination or drag the piece. Use the arrows below the board to step through the line. You can change sides if the line includes a reply.
- **Practice** offers hints. **Test** hides them. **Random** picks a related line in which the opponent varies first, when one is available. A different legal move may be sound even if it falls outside the selected sequence.
- **Play Stockfish** starts from the last position of the selected opening. The engine uses the same local settings as the analysis board.
- **From my games** groups recognized openings by frequency and win rate. A departure marks where the game left the catalog. Completed reviews can suggest a drill for a missed move when Stockfish's top choice is in the catalog. **Retry position** opens the matching position, which can come from another move order.
- **My training** tracks each side separately. Each position counts once per attempt. A hint or a wrong legal move marks a miss. Solve the position without help to clear it. A completed lesson starts a one-day review interval. Clean recalls progress through 1, 3, 7, 14 and 30 days. A miss makes the line due immediately.

Favorites, opening scores and review dates use browser local storage for the selected player. They stay on that browser and local address. Clearing site data removes them. Game imports and full game reviews still live in server memory.

## Move badges

During review, each move gets a color-coded badge on the top right of the piece that moved. The same badge appears in the move list and review summary. Analysis can reuse an existing review in the current session. Retries and alternate lines hide the game badge.

## Piece sounds

The speaker button beside **Flip board** mutes or enables wooden piece sounds in Review and Analysis. The browser remembers this preference. Playing or stepping through moves triggers original wooden effects. Checkmate and check take priority over castling, promotion, capture and ordinary moves. The six local WAV files are in `public/sounds/`. Imports and background engine searches are silent.

## Session and privacy

The local service binds to 127.0.0.1. One Python process holds imported games and completed reviews in memory and shares them across tabs. Reloading the browser fetches the session again. Restarting the service clears the session. There is no database or game export to disk. Browser view state such as the selected move can reset on reload.

The [Chess.com public API](https://www.chess.com/news/view/published-data-api) receives the requested username on import and sync. No login is needed. Reviews, grading and explanations run locally. Do not expose this single-user service to the internet. Hosted use would require user isolation, resource limits and access controls.

## How reviews work

- [library.py](library.py) loads monthly archives and replays standard chess games. Other variants and games with unreadable moves remain listed when metadata permits, with analysis disabled. Opening names use positions from the [Lichess opening catalog](https://github.com/lichess-org/chess-openings), included under CC0 in `data/a.tsv` through `data/e.tsv`.
- [review.py](review.py) uses separate Stockfish processes for live analysis and whole games. Target depths are 15 for live lines, 12 for review and 15 for selected tactical checks. Each search also has a 1.2 second time limit. The evaluation bar is from White’s perspective. A positive score favors White.
- Estimated accuracy uses the [Lichess winning chance and move accuracy formulas](https://lichess.org/page/accuracy). It combines a volatility-weighted mean and harmonic mean. The app assigns zero loss for the engine's first choice. Other moves lose the change in estimated winning chances from the mover's perspective, with a floor of zero.
- Each move gets one label. A recognized opening sequence with minimal loss can earn Book. A near-best move offering material can earn Brilliant if accepting it still holds up. Great requires a confirmed gap of at least 15 percentage points over the runner-up and a playable position. Miss marks a lost winning chance after a substantial opponent error.
- Otherwise the first choice is Best. Other moves earn Excellent up to 2 percentage points of loss, Good up to 5, Inaccuracy up to 10, Mistake up to 20, and Blunder above 20. These are local heuristics. Labels and accuracy can differ from Chess.com, particularly for sacrifices, near-equal moves and complex tactics. Local explanations fall back to an evaluation change and suggested line when no specific tactic is verified.

## Verification

```sh
npm test
npm run build
npm run test:ui
TEMPO_LIVE=1 npm run test:ui
```

Browser tests use an installed Chrome and start a separate test server on port 8766. The optional live case imports a public Chess.com account and depends on network availability. The command line tool still works independently.

```sh
.venv/bin/python engine.py --lines 3 e4 e5 Nf3 Nc6
.venv/bin/python engine.py f3 e5 g4
```
