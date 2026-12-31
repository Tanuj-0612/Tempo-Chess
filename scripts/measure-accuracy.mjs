import { chromium } from "playwright";
import { Chess } from "chess.js";
import { createServer } from "vite";
import { mkdirSync, writeFileSync } from "node:fs";
import { calibrate } from "./calibrate.mjs";

const user = process.argv[2]?.toLowerCase();
if (!user || !/^[a-z0-9_-]{1,50}$/.test(user))
  throw Error("Run npm run calibrate -- USERNAME");
const quality = process.env.QUALITY || "Quick",
  engine = process.env.ENGINE || "Lite";
if (!["Quick", "Deep"].includes(quality) || !["Lite", "Full"].includes(engine))
  throw Error("Use Lite or Full and Quick or Deep");

const server = await createServer({
  server: { host: "127.0.0.1", port: 8789, hmr: false, open: false },
});
async function newPage(browser) {
  const page = await browser.newPage();
  await page.route("**/measure.html", (r) =>
    r.fulfill({
      contentType: "text/html",
      body: "<!doctype html><title>Tempo calibration</title>",
    }),
  );
  await page.goto(server.resolvedUrls.local[0] + "measure.html");
  return page;
}

async function collect() {
  // Use the same archive requests and retries as the UI. Headless requests may be blocked.
  const browser = await chromium.launch({ channel: "chrome", headless: false });
  try {
    const page = await newPage(browser);
    const get = (suffix) =>
      page.evaluate(
        async (path) => {
          const { getArchive } = await import("/src/archive.ts");
          return getArchive(path, new AbortController().signal);
        },
        user + "/games/" + suffix,
      );
    const { archives } = await get("archives");
    const eligible = new Map();
    for (const month of [...new Set(archives.map((a) => a.slice(-7)))]
      .sort()
      .reverse()) {
      const { games } = await get(month);
      for (const g of games) {
        if (
          g.rules !== "chess" ||
          g.time_class !== "rapid" ||
          !["white", "black"].every(
            (c) =>
              Number.isFinite(g[c]?.rating) &&
              Number.isFinite(g.accuracies?.[c]) &&
              g.accuracies[c] >= 0 &&
              g.accuracies[c] <= 100,
          )
        )
          continue;
        const color = ["white", "black"].find(
          (c) => g[c].username?.toLowerCase() === user,
        );
        if (!color) continue;
        const board = new Chess();
        try {
          board.loadPgn(g.pgn);
        } catch {
          continue;
        }
        const history = board.history({ verbose: true });
        if (history.length < 10) continue;
        eligible.set(g.url, {
          time: g.end_time,
          reference: g.accuracies,
          game: {
            start: history[0].before,
            moves: history.map((m) => m.san),
            wr: g.white.rating,
            br: g.black.rating,
            color,
          },
        });
      }
      console.log(month, eligible.size, "eligible games");
      if (eligible.size >= 31) break;
    }
    if (eligible.size < 20)
      throw Error("Need at least 20 rapid games with scores for both players");
    return [...eligible.values()].sort((a, b) => b.time - a.time).slice(0, 31);
  } finally {
    await browser.close();
  }
}

async function measure(games) {
  const browser = await chromium.launch({ channel: "chrome" });
  const results = [];
  let next = 0;
  async function worker() {
    const page = await newPage(browser);
    await page.evaluate(async (engine) => {
      const { chooseEngine } = await import("/src/engine.ts");
      chooseEngine(engine);
      window.measure = (await import("/src/review.ts")).review;
    }, engine);
    while (next < games.length) {
      const index = next++;
      // The engine receives moves, ratings and color only. Join targets after analysis.
      const { reference, game } = games[index];
      const data = await page.evaluate(
        async ([g, quality]) => {
          const { rows, build, elapsed } = await window.measure(
            "benchmark",
            g,
            quality,
            new AbortController().signal,
            () => {},
          );
          return {
            build,
            quality,
            elapsed,
            rows: rows.map(({ color, before, after, san, best, loss }) => ({
              color,
              before,
              after,
              best: best.san === san,
              loss,
            })),
          };
        },
        [game, quality],
      );
      if (data.build !== engine || data.rows.length !== game.moves.length)
        throw Error("Incomplete or mixed engine run");
      results.push({ index, wr: game.wr, br: game.br, reference, ...data });
      console.log(
        results.length + "/" + games.length,
        game.moves.length,
        "plies",
        Math.round(data.elapsed / 1000) + "s",
      );
    }
  }
  try {
    await Promise.all(Array.from({ length: 4 }, worker));
    return results;
  } finally {
    await browser.close();
  }
}

try {
  await server.listen();
  const results = await measure(await collect());
  const report = calibrate(results);
  mkdirSync(".calibration", { recursive: true, mode: 0o700 });
  writeFileSync(".calibration/measurements.json", JSON.stringify(results), {
    mode: 0o600,
  });
  console.log(JSON.stringify(report, null, 2));
} finally {
  await server.close();
}
