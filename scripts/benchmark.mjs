import { chromium } from "playwright";
import { Chess } from "chess.js";
import { strToU8, strFromU8, gunzipSync } from "fflate";
import { spawn } from "node:child_process";
import { cpus } from "node:os";
import { readFileSync } from "node:fs";

const sample = JSON.parse(readFileSync("data/samples.json", "utf8"))[16];
const plies = process.env.LONG ? 160 : 80;
const board = new Chess();
for (const san of sample.moves.split(" ")) board.move(san);
while (board.history().length < plies) {
  const move = board.moves().find((s) => {
    board.move(s);
    const valid = !board.isGameOver();
    board.undo();
    return valid;
  });
  if (!move) throw Error("Benchmark position ended early");
  board.move(move);
}
const user = "tempo";
const fixture = {
  time_class: "rapid",
  rated: true,
  rules: "chess",
  time_control: "600",
  end_time: Math.floor(Date.now() / 1000),
  url: "benchmark",
  white: { username: user, rating: 1400, result: "win" },
  black: { username: "opponent", rating: 1400, result: "resigned" },
  pgn: board.pgn(),
};
const server = spawn(process.execPath, [
  "scripts/static.mjs",
  process.env.BENCH_DIST || "dist",
  "8776",
]);
const browser = await chromium.launch({ channel: "chrome" });
try {
  console.log(cpus()[0].model, browser.version());
  for (let run = 1; run <= Number(process.env.RUNS ?? 3); run++)
    for (const build of ["Lite", "Full"]) {
      const p = await browser.newPage();
      p.setDefaultTimeout(12000);
      p.on("pageerror", console.error);
      const url = "https://api.chess.com/pub/player/tempo/games/";
      await p.route(url + "**", (route) =>
        route.fulfill({
          json: route.request().url().endsWith("archives")
            ? {
                archives: [
                  url + new Date().toISOString().slice(0, 7).replace("-", "/"),
                ],
              }
            : { games: [fixture] },
        }),
      );
      await p.goto("http://127.0.0.1:8776/Tempo-Chess/");
      const button = (name) => p.getByRole("button", { name, exact: true });
      await p.locator(".card").first().waitFor();
      await p.getByLabel("Stockfish engine").selectOption(build);
      await button("Import games").click();
      await p.getByLabel("Chess.com username").fill(user);
      await p.locator("dialog .primary").click();
      await p
        .locator(".card")
        .first()
        .getByText("tempo", { exact: true })
        .waitFor();
      const now = () => p.evaluate(() => performance.now());
      let t = await now();
      await p.locator(".card .outline").first().click();
      await p.waitForFunction(() =>
        document.querySelector(".line span")?.textContent?.startsWith("1. "),
      );
      const cold = Math.round((await now()) - t);
      const startup = await p.evaluate(() =>
        Math.round(
          performance.getEntriesByName("engine-ready").at(-1).duration,
        ),
      );
      t = await now();
      await button("Next move").click();
      await p.waitForFunction(() =>
        document.querySelector(".line span")?.textContent?.startsWith("1... "),
      );
      const warm = Math.round((await now()) - t);
      if (process.env.OPENINGS_ONLY) {
        await button("Openings").click();
        await p.locator(".opCardBody").first().click();
        await p.getByLabel("Play as").selectOption("black");
        const coach = (part) =>
          p.waitForFunction(
            (text) =>
              document.querySelector(".opCoach")?.textContent?.includes(text),
            part,
          );
        await coach("Play 1...e5");
        const square = (id) => p.locator('[data-square="' + id + '"]').click();
        await square("e7");
        t = await now();
        await square("e5");
        await coach("Play 2...Nc6");
        const scripted = Math.round((await now()) - t);
        await button("Play Stockfish").click();
        await coach("Your move");
        await square("c5");
        t = await now();
        await square("b4");
        await coach("2 plies");
        const reply = Math.round((await now()) - t);
        console.log({ run, build, scripted, reply });
        await p.close();
        continue;
      }
      if (process.env.LIVE_ONLY) {
        console.log({ run, build, cold, warm, startup });
        await p.close();
        continue;
      }
      await button("First move").click();
      await p.locator(".tabs").getByText("Game Review").click();
      for (const quality of process.env.LONG ? ["Quick"] : ["Quick", "Deep"]) {
        if (quality === "Deep") await button("Deep review").click();
        await p
          .locator(".reviewOptions small")
          .filter({ hasText: quality })
          .waitFor();
        await p
          .getByText("Game summary")
          .or(p.getByText("Retry review"))
          .first()
          .waitFor({ timeout: 160000 });
        if (await p.getByText("Retry review").isVisible())
          throw Error(await p.locator(".studyInner").innerText());
        await p
          .locator(".secondaryReview")
          .waitFor({ state: "hidden", timeout: 160000 });
        const raw = await p.evaluate(() =>
          sessionStorage.getItem("tempo.session.v2"),
        );
        const result = JSON.parse(
          strFromU8(gunzipSync(strToU8(raw, true))),
        ).reviews.at(-1)[1];
        if (
          result.quality !== quality ||
          result.build !== build ||
          result.rows.length !== plies
        )
          throw Error(
            JSON.stringify([result.quality, result.build, result.rows.length]),
          );
        const depths = result.rows
          .map((r) => r.best.depth)
          .sort((a, b) => a - b);
        console.log(
          JSON.stringify({
            run,
            build,
            quality,
            cold,
            warm,
            startup,
            heapMB: await p.evaluate(() =>
              Math.round(performance.memory.usedJSHeapSize / 1e6),
            ),
            elapsed: Math.round(result.elapsed),
            plies,
            depth: depths[plies / 2],
            bytes: raw.length,
          }),
        );
      }
      await p.close();
    }
} finally {
  await browser.close();
  server.kill();
}
