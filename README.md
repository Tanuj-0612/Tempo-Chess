# Tempo

Tempo is a browser-only chess dashboard. Import public Chess.com games, explore positions, review key moments and practice openings. Stockfish 19 runs locally in a Web Worker. There is no application server or database.

## Run locally

Install Node.js 22.12 or newer and run these commands from the project directory.

```sh
npm ci
npm start
```

Open [Tempo](http://127.0.0.1:8765/). Control-C stops the static preview. For live development use `npm run dev`.

`npm run build` regenerates the opening index, copies the two single-threaded Stockfish.js builds and their license, checks TypeScript and produces `dist/`. A static host can serve that directory at the root or a subpath such as `/Tempo-Chess/`. Use a trailing slash and serve WebAssembly as `application/wasm` and scripts as JavaScript. No cross-origin isolation headers are needed. Use HTTP or HTTPS to run workers. Opening the HTML as a local file will fail.

## First session

1. The initial library contains generated **Sample games**. They demonstrate the interface and do not represent real players or actual competitive results. Select **Import games**, enter a Chess.com username and choose 30 days, 90 days, one year or all time. Use the player menu to switch back to the examples.
2. The newest archives load first. Refresh checks for new results. Chess.com can cache its public data, so new games can take time to appear. All time may take several minutes and significant memory for a large account. Keep the tab open until import finishes. Automatic sync checks for new games about every five minutes while the library is visible. Manual refresh checks the entire selected range.
3. Filter by opponent, period, speed, result, color, opening, opponent rating or rated status. Both summaries count all matching games, including those below **Load more**. Each opening bar shows wins, draws and losses in order. Select the opening to filter the list.
4. Select **Game Review** to run Quick review. Choose **Deep** for a longer search. Quick stays usable while Deep runs. Select a point on the graph, a move or a grade. Try a mistake again, reveal a suggestion or select **Explain**. The app can cancel and retry a review. One full review runs at a time.
5. **Analysis** opens the selected game for exploration. Use arrows or the controls to step through moves. Click a piece and destination or drag to try a move. Choose a promotion piece when prompted. Select a line to follow it, then **Return to game** to discard the variation. The top navigation also offers a standalone analysis board.

## Opening trainer

Open [Openings](http://127.0.0.1:8765/#openings) to search 3,865 local lines by name, ECO code or moves. The ten **Guided lessons** include notes for every move, a middlegame plan and a tactical warning. Other lines offer the same board and drills with arrows in Learn mode. Their difficulty labels estimate the length of the sequence.

- **Learn** shows the next move and plays the other side automatically. Select a piece and a destination or drag the piece. Use the arrows below the board to step through the line. You can change sides if the line includes a reply.
- **Practice** offers hints. **Test** hides them. **Random** picks a related line in which the opponent varies first, when one is available. A different legal move may be sound even if it falls outside the selected sequence.
- **Play Stockfish** starts from the last position of the selected opening. The engine uses the same local settings as the analysis board.
- **From my games** groups recognized openings by frequency and win rate. A departure marks where the game left the catalog. Completed reviews can suggest a drill for a missed move when Stockfish's top choice is in the catalog. **Retry position** opens the matching position, which can come from another move order.
- **My training** tracks each side separately. Each position counts once per attempt. A hint or a wrong legal move marks a miss. Solve the position without help to clear it. A completed lesson starts a one-day review interval. Clean recalls progress through 1, 3, 7, 14 and 30 days. A miss makes the line due immediately.

Favorites, opening scores and review dates use browser local storage for the selected player. They stay on that browser and local address. Clearing site data removes them. The current library and its completed reviews use separate tab storage.

## Explore during Game Review

Click or drag a legal move on the reviewed board. Playing the recorded move advances the game. An alternative appears under the numbered row it replaces. For example, after 9.Bd3, try 9...Bxe5 10.dxe5. Step through the line with the arrow keys or select a move to branch again. The variation has a separate live evaluation. **Resume** clears it and restores the starting review position with the original grades, graph and accuracy.

**Retry** starts one move earlier. **Reveal** plays Stockfish’s choice with a sound and Best badge. After about 1.8 seconds the game returns to the recorded move. A correct retry also lands on the board. Navigating away cancels that return.

## Move badges

During review, each move gets a color-coded badge on the top right of the piece that moved. The same badge appears in the move list and review summary. Analysis can reuse an existing review in the current session. Retries and alternate lines hide the game badge.

## Piece sounds

The speaker button beside **Flip board** mutes or enables wooden piece sounds in Review and Analysis. The browser remembers this preference. Playing or stepping through moves triggers original wooden effects. Checkmate and check take priority over castling, promotion, capture and ordinary moves. The six local WAV files are in `public/sounds/`. Imports and background engine searches are silent.

## Session and privacy

The active library and completed reviews are compressed into a versioned `sessionStorage` snapshot. Refreshing the same tab restores them. Unfinished jobs and temporary positions are discarded. Independent tabs have separate libraries. Switching players replaces the active snapshot. The browser controls when a session ends, including recovery of closed tabs. Reviews from the old Python process are not migrated.

If storage fills, Tempo prioritizes reviewed games and warns before a refresh can lose data. Blocked storage leaves the app usable in memory. Engine selection, sounds, favorites and training progress use longer-lived local storage.

Your browser sends the requested username directly to the [Chess.com public API](https://www.chess.com/news/view/published-data-api). Imports require network access. A network block, a challenge or throttling can prevent import. The library shows an error and a retry action. The live Chrome check imported 935 games. Headless Chrome encountered a challenge, so use the headed command below for the live test.

## Engine and performance

**Auto** favors Lite on mobile, low-memory, slow or metered connections and when device information is limited. It chooses Full on eligible desktops with at least eight logical cores. You can override it. If Full fails to initialize, Tempo offers a retry while using Lite. Browsing games and practicing catalog lines do not load an engine.

A first download of the uncompressed worker and WebAssembly is about **1.9 MB for Lite** or **99.2 MB for Full**. At 10 Mbps this alone takes about 1.5 or 79 seconds. Transfer compression and browser caching depend on the host. The player menu links to the bundled GPL v3 license and [Stockfish.js v19.0.2 source and build scripts](https://github.com/nmrugg/stockfish.js/tree/v19.0.2). The build copies the unmodified single-threaded files from the pinned npm package.

### Measured in Chrome

Three runs per build on an Apple M5 MacBook Air with Chrome 159.0.8154.113, headless, using the static build at a local subpath. Times are medians with full ranges. The first evaluation includes local asset load, startup and UI delays. The next position uses the running worker. The reviews used the same generated 40-move game, extended from sample 17, and a warm engine. These results describe this fixture and machine.

| Operation | Lite | Full |
| --- | ---: | ---: |
| Worker creation to ready, including local load | 75 ms (60–78) | 307 ms (304–323) |
| First evaluation | 489 ms (487–504) | 838 ms (820–871) |
| Next position | 432 ms (432–432) | 482 ms (482–498) |
| Quick, 80 half-moves | 1.78 s (1.77–1.78) | 2.04 s (2.03–2.34) |
| Deep, 80 half-moves | 26.98 s (25.19–28.82) | 33.73 s (33.24–35.30) |
| Quick, extended to 160 half-moves | 3.07 s (3.07–3.13) | 3.50 s (3.49–3.59) |
| Scripted opening reply, including 550 ms pause | 594 ms (591–595) | 596 ms (592–609) |
| Warm Stockfish reply from the same opening | 147 ms (146–162) | 178 ms (166–179) |

Median search depths were 12 for Quick and 16 for Deep in all 40-move runs. Chrome reported a page JavaScript heap of 11–29 MB after reviews. This excludes worker and WASM memory and cannot predict total device memory use.

### Device estimates

Planning ranges with a warm engine, 81 positions and roughly eight extra checks. A search can finish early at its depth target. Slow devices may reach a lower depth. No physical mobile measurements were available. Safari automation was disabled on the test Mac.

| Device | Analysis or engine reply | Quick, 40 moves | Deep, 40 moves |
| --- | ---: | ---: | ---: |
| Recent laptop or desktop | 0.3–0.6 s | 9–18 s | 36–72 s |
| Recent phone or tablet | 0.5–1 s | 18–36 s | 1–2.5 min |
| Older phone | 0.8–1.5 s | 36–71 s | 2.5–5 min |

Ordinary opening practice uses the same scripted pause on every device. Position analysis targets depth 15. Quick targets 12, with 15 for selected tactical checks. Deep targets 16 and 18 respectively. Quick allows 165, 300 or 550 ms per position depending on device signals. Deep allows four times that and tactical verification doubles the applicable limit.

## How reviews work

- [The import worker](src/archive.worker.ts) replays standard games with chess.js. Other variants and games with unreadable moves remain listed when metadata permits, with analysis disabled. Opening names use positions from the [Lichess opening catalog](https://github.com/lichess-org/chess-openings), included under CC0 in `data/a.tsv` through `data/e.tsv`.
- [Review](src/review.ts) shares one [engine worker](src/engine.ts) with live searches and opening play. Positive evaluations favor White. The [scoring rules](src/grading.ts) run locally.
- Estimated accuracy uses the [Lichess winning chance and move accuracy formulas](https://lichess.org/page/accuracy). It combines a volatility-weighted mean and harmonic mean. The app assigns zero loss for the engine's first choice. Other moves lose the change in estimated winning chances from the mover's perspective, with a floor of zero.
- Each move gets one label. A recognized opening sequence with minimal loss can earn Book. A near-best move offering material can earn Brilliant if accepting it still holds up. Great requires a confirmed gap of at least 15 percentage points over the runner-up and a playable position. Miss marks a lost winning chance after a substantial opponent error.
- Otherwise the first choice is Best. Other moves earn Excellent up to 2 percentage points of loss, Good up to 5, Inaccuracy up to 10, Mistake up to 20, and Blunder above 20. These are local heuristics. Labels and accuracy can differ from Chess.com, particularly for sacrifices, near-equal moves and complex tactics. Local explanations fall back to an evaluation change and suggested line when no specific tactic is verified.

## Verification

```sh
npm test
npm run build
npm run test:ui
TEMPO_LIVE=1 npm run test:ui -- --headed
npm run benchmark
OPENINGS_ONLY=1 npm run benchmark
LONG=1 npm run benchmark
```

The UI tests use an installed Chrome, serve static files on port 8766 and replay all 3,865 opening lines. The optional live case imports public games and needs network access. Benchmarks use port 8776. Set `RUNS` to override the default three repetitions. The previous Python implementation remains available for reference. Its optional `npm run test:reference` suite needs the original virtual environment and native Stockfish. The browser app and its build do not use them.
