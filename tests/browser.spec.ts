import { readFileSync } from "node:fs";
import { Chess } from "chess.js";
import { gzipSync, gunzipSync, strFromU8, strToU8 } from "fflate";
import { test, expect, Page } from "@playwright/test";
const button = (p: Page, name: string) =>
  p.getByRole("button", { name, exact: true });
const sq = (p: Page, id: string) => p.locator('[data-square="' + id + '"]');
const click = async (p: Page, move: string) => {
  await sq(p, move.slice(0, 2)).click();
  await sq(p, move.slice(2)).click();
};
const moves =
  "1. d4 d5 2. Nf3 Nf6 3. Ne5 g6 4. Bg5 Bg7 5. e3 O-O 6. Nc3 e6 7. Qf3 Qe8 8. Bxf6 Bxf6 9. Bd3 Nd7 10. Nxd7 Bxd7 *";
async function imported(
  p: Page,
  pgn = moves,
  regression?: { wr: number; br: number; whiteWins: boolean },
) {
  const prefix = "https://api.chess.com/pub/player/tempo/games/";
  const month = prefix + new Date().toISOString().slice(0, 7).replace("-", "/");
  const fixture = {
    url: "game-1",
    pgn,
    time_class: "rapid",
    time_control: "600",
    rated: true,
    rules: "chess",
    white: {
      username: "Guest",
      rating: regression?.wr ?? 650,
      result: regression?.whiteWins ? "win" : "resigned",
    },
    black: {
      username: "Tempo",
      rating: regression?.br ?? 651,
      result: regression?.whiteWins ? "resigned" : "win",
    },
    end_time: Math.floor(Date.now() / 1000),
  };
  await p.route(prefix + "**", (r) =>
    r.fulfill({
      json:
        r.request().url() === month
          ? { games: [fixture, fixture] }
          : { archives: [month] },
    }),
  );
  await p.goto("/Tempo-Chess/");
  await p
    .getByLabel("Stockfish engine")
    .selectOption(regression && process.env.FULL ? "Full" : "Lite");
  await button(p, "Import games").click();
  await p.getByLabel("Chess.com username").fill("tempo");
  await p.locator("dialog .primary").click();
  await expect(p.locator(".card")).toHaveCount(1);
  await expect(p.locator(".card")).toContainText("Guest");
  await p.locator(".card .soft").click();
  await p.getByText("Game summary").waitFor();
}
test("9...Bxe5 10.dxe5 branches inline and Resume restores 9.Bd3", async ({
  page: p,
}) => {
  const paths: string[] = [];
  p.on("request", (r) => paths.push(new URL(r.url()).pathname));
  await imported(p);
  const main = p.locator(".gameRow button"),
    graph = p.locator(".evalGraph polyline");
  const before = await graph.getAttribute("points");
  await main.nth(16).click();
  await click(p, "f6e5");
  await click(p, "d4e5");
  const line = p.locator(".inlineLine");
  await expect(line).toContainText("9...Bxe5");
  await expect(line).toContainText("10.dxe5");
  await expect(line.locator("..").locator(".gameRow")).toContainText("Nd7");
  await expect(p.locator(".exploreStatus span")).not.toBeEmpty();
  await expect(sq(p, "e5").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "wP",
  );
  await p.keyboard.press("ArrowLeft");
  await expect(sq(p, "e5").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "bB",
  );
  await p.keyboard.press("ArrowRight");
  await expect(sq(p, "e5").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "wP",
  );
  await expect(p.locator(".exploreStatus span")).not.toBeEmpty();
  if (process.env.TEMPO_SCREEN)
    await p.screenshot({ path: "test-results/variation.png" });
  await button(p, "Resume").click();
  await expect(line).toHaveCount(0);
  await expect(main.nth(16)).toHaveClass("here");
  await expect(graph).toHaveAttribute("points", before!);
  await expect(sq(p, "e5").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "wN",
  );
  await p.setViewportSize({ width: 390, height: 844 });
  await button(p, "Flip board").click();
  await click(p, "f6e5");
  await button(p, "Resume").click();
  await button(p, "Next move").click();
  await expect(main.nth(17)).toHaveClass("here");
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(paths.filter((path) => path.startsWith("/api/"))).toEqual([]);
});
test("Reveal and a correct Retry visibly move and return without changing the original", async ({
  page: p,
}) => {
  await imported(p, "1. f3 e5 2. g4 Qh4# 0-1");
  await p.locator(".gameRow button").nth(2).click();
  const pieces = () =>
    p
      .locator("[data-square]")
      .evaluateAll((s) =>
        s
          .map(
            (n) =>
              n.querySelector("[data-piece]")?.getAttribute("data-piece") ||
              "-",
          )
          .join(","),
      );
  await expect(sq(p, "g4").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "wP",
  );
  const recorded = await pieces();
  await button(p, "Retry").click();
  await expect(sq(p, "g2").locator("[data-piece]")).toHaveAttribute(
    "data-piece",
    "wP",
  );
  const before = await pieces();
  await click(p, "g2g4");
  await expect(p.getByText(/is legal. Try/)).toBeVisible();
  await expect.poll(pieces).toEqual(before);
  await button(p, "Reveal").click();
  const best = p.locator(".onBoard[aria-label=Best]");
  await expect(best).toBeVisible();
  await expect.poll(pieces).not.toEqual(before);
  const preview = await pieces();
  expect(preview).not.toEqual(before);
  expect(preview).not.toEqual(recorded);
  await expect.poll(pieces).toEqual(recorded);
  await expect(p.locator(".inlineLine")).toHaveCount(0);
  const squares = await p
    .locator("[data-square]")
    .evaluateAll((s) => s.map((el) => el.getAttribute("data-square")!));
  const diff = squares.filter(
    (_, i) => before.split(",")[i] !== preview.split(",")[i],
  );
  const from = diff.find(
    (id) => before.split(",")[squares.indexOf(id)] !== "-",
  )!;
  await button(p, "Retry").click();
  await click(p, from + diff.find((id) => id !== from)!);
  await expect(p.getByText(/Correct!/)).toBeVisible();
  await expect.poll(pieces).toEqual(preview);
  await button(p, "Next move").click();
  await p.waitForTimeout(1900);
  await expect(p.locator(".gameRow .here")).toContainText("Qh4#");
});
test("Deep cancellation preserves Quick and completed reviews survive reload", async ({
  page: p,
}) => {
  await imported(p, "1. f3 e5 2. g4 Qh4# 0-1");
  await button(p, "Deep review").click();
  await button(p, "Cancel review").click();
  await expect(p.getByText("Showing Quick review")).toBeVisible();
  await button(p, "Retry review").click();
  await expect(p.locator(".secondaryReview")).toBeHidden({ timeout: 15000 });
  const scores = await p.locator(".scorecards strong").allTextContents();
  expect(scores).toHaveLength(2);
  const raw = await p.evaluate(() =>
    sessionStorage.getItem("tempo.session.v2")!,
  );
  const saved = JSON.parse(strFromU8(gunzipSync(strToU8(raw, true))));
  expect(saved.reviews).toHaveLength(2);
  for (const [, result] of saved.reviews)
    result.accuracy = { white: -1, black: -1 };
  await p.evaluate(
    (value) => sessionStorage.setItem("tempo.session.v2", value),
    strFromU8(gzipSync(strToU8(JSON.stringify(saved))), true),
  );
  let newCalls = 0;
  p.on("request", (r) => {
    if (/stockfish-19|api.chess.com/.test(r.url())) newCalls++;
  });
  await p.reload();
  await p.getByText("View review").first().click();
  await p.getByText("Game summary").waitFor();
  await button(p, "Deep review").click();
  await expect(p.locator(".reviewOptions")).toContainText("Deep");
  await expect(p.locator(".secondaryReview")).toBeHidden();
  await expect(p.locator(".scorecards strong")).toHaveText(scores);
  expect(newCalls).toBe(0);
});
test("opening drills never load an engine and Full has a Lite fallback", async ({
  page: p,
}) => {
  let workers = 0;
  p.on("worker", () => workers++);
  await p.goto("/Tempo-Chess/#openings");
  await p.locator(".opCardBody").first().click();
  await click(p, "e2e4");
  await expect(p.locator(".opCoach")).toContainText("Play 2.Nf3");
  expect(workers).toBe(0);
  await p.route("**/stockfish-19-single.js", (r) => r.abort());
  await p.getByLabel("Stockfish engine").selectOption("Full");
  await button(p, "Analysis board").click();
  await expect(p.locator(".fallback")).toContainText("Using Lite");
  await p.locator(".line").first().waitFor();
});

test("the temporary library belongs to one tab", async ({
  page: p,
  context,
}) => {
  await imported(p, "1. e4 e5 *");
  const another = await context.newPage();
  await another.goto("/Tempo-Chess/");
  await expect(another.locator(".account")).toContainText("Sample games");
  await another.close();
  await p.reload();
  await expect(p.locator(".account")).toContainText("tempo");
  await expect(p.locator(".card")).toHaveCount(1);
  await button(p, "Refresh").click();
  await expect(p.locator(".notice")).toBeHidden();
  await expect(p.locator(".card")).toHaveCount(1);
});
test("no session storage still allows reviews", async ({ page: p }) => {
  await p.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new DOMException("Blocked", "SecurityError");
      },
    }),
  );
  await imported(p, "1. e4 e5 *");
  await expect(p.getByRole("alert")).toContainText("Tab storage unavailable");
});
test("a quota warning keeps the most important games on refresh", async ({
  page: p,
}) => {
  await p.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === "tempo.session.v2" && v.length > 6000)
        throw new DOMException("Too large", "QuotaExceededError");
      set.call(this, k, v);
    };
  });
  await p.goto("/");
  await expect(p.getByRole("alert")).toContainText("Tab storage is full");
  await expect(p.locator(".subheading h2 span")).toHaveText("48");
  await p.reload();
  await expect(p.getByRole("alert")).toContainText("Tab storage is full");
  const count = Number(await p.locator(".subheading h2 span").innerText());
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThan(48);
});
test("a blocked archive shows a retry and keeps the current library", async ({
  page: p,
}) => {
  await imported(p, "1. d4 d5 *");
  await p.locator(".studyTitle button").click();
  await p.route("**/tempo/games/archives", (r) => r.fulfill({ status: 403 }));
  await button(p, "Refresh").click();
  await expect(p.locator(".notice")).toContainText("Chess.com did not allow");
  await expect(button(p, "Retry")).toBeVisible();
  await expect(p.locator(".card")).toHaveCount(1);
});
test.describe("touch review", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test("direct Reveal animates Black's mating line and returns to the played move", async ({
    page: p,
  }) => {
    await imported(p, "1. f3 e5 2. g4 Nc6 *");
    await button(p, "Flip board").tap();
    await button(p, "Last move").tap();
    await expect(sq(p, "c6").locator("[data-piece]")).toHaveAttribute(
      "data-piece",
      "bN",
    );
    await p.evaluate(() => {
      document.addEventListener("transitionstart", (e) => {
        if (
          e.propertyName === "transform" &&
          (e.target as HTMLElement).closest("[data-square]")
        )
          document.body.dataset.moved = "true";
      });
    });
    await button(p, "Reveal").tap();
    await expect(sq(p, "h4").locator("[data-piece]")).toHaveAttribute(
      "data-piece",
      "bQ",
    );
    await expect(p.locator("body")).toHaveAttribute("data-moved", "true");
    await expect(sq(p, "h4").locator(".onBoard")).toHaveAttribute(
      "aria-label",
      "Best",
    );
    await expect(sq(p, "c6").locator("[data-piece]")).toHaveAttribute(
      "data-piece",
      "bN",
    );
    await expect(sq(p, "d8").locator("[data-piece]")).toHaveAttribute(
      "data-piece",
      "bQ",
    );
    await expect(p.locator(".inlineLine")).toHaveCount(0);
  });
  for (const [name, pgn, move, san, piece] of [
    ["castling", "1. e4 e5 2. Nf3 Nc6 3. Bc4 Nf6 4. d3 *", "e1g1", "O-O", "wK"],
    ["en passant", "1. e4 a6 2. e5 d5 3. d4 *", "e5d6", "exd6", "wP"],
    [
      "underpromotion",
      '[SetUp "1"]\n[FEN "8/P7/4k3/8/8/4K3/8/8 w - - 0 1"]\n\n1. Kd4 *',
      "a7a8",
      "a8=N",
      "wN",
    ],
  ]) {
    test(name + " in an alternate line", async ({ page: p }) => {
      await imported(p, pgn);
      await button(p, "Last move").tap();
      await button(p, "Previous move").tap();
      await sq(p, move.slice(0, 2)).tap();
      await sq(p, move.slice(2)).tap();
      if (name === "underpromotion") await button(p, "Knight").tap();
      await expect(p.locator(".inlineLine")).toContainText(san);
      await expect(
        sq(p, move.slice(2)).locator("[data-piece]"),
      ).toHaveAttribute("data-piece", piece);
      await button(p, "Resume").tap();
      await expect(p.locator(".inlineLine")).toHaveCount(0);
      await expect(sq(p, move.slice(0, 2)).locator("[data-piece]")).toHaveCount(
        1,
      );
    });
  }
});

for (const game of [
  { id: "191378878720", wr: 403, br: 428, whiteWins: false },
  { id: "191379266546", wr: 652, br: 644, whiteWins: true },
]) {
  test(game.id + " matches the reported move labels", async ({ page: p }) => {
    test.setTimeout(360000);
    const board = new Chess();
    for (const san of readFileSync("tests/game-" + game.id + ".txt", "utf8")
      .trim()
      .split(" "))
      board.move(san);
    expect(board.isCheckmate()).toBe(true);
    await imported(p, board.pgn(), game);
    for (const mode of ["Quick", ...(process.env.DEEP ? ["Deep"] : [])]) {
      if (mode === "Deep") {
        await button(p, "Deep review").click();
        await p
          .locator(".secondaryReview")
          .waitFor({ state: "hidden", timeout: 200000 });
      }
      const raw = await p.evaluate(() =>
        sessionStorage.getItem("tempo.session.v2"),
      );
      const { rows, accuracy, elapsed, quality, build } = JSON.parse(
        strFromU8(gunzipSync(strToU8(raw!, true))),
      ).reviews.at(-1)[1];
      expect(quality).toBe(mode);
      expect(build).toBe(process.env.FULL ? "Full" : "Lite");
      console.log(
        game.id,
        quality,
        build,
        accuracy,
        Math.round(elapsed / 1000) + "s",
      );
      for (let n = 1; n < rows.length; n++)
        expect(rows[n].before).toBe(rows[n - 1].after);
      if (game.id === "191379266546") {
        expect(rows).toHaveLength(99);
        for (const [ply, san] of [
          [26, "Bd3"],
          [29, "Ne5"],
          [39, "f5"],
        ] as const) {
          const row = rows[ply];
          console.log(
            row.san,
            row.grade,
            row.before,
            row.after,
            row.confidence,
            row.explanation,
          );
          expect(row.san).toBe(san);
          expect.soft(row.grade).toBe("Mistake");
          expect.soft(row.confidence).toBeTruthy();
        }
        expect(rows[39].after).toBeGreaterThan(200);
        expect(rows[29].explanation).toContain("Bd3");
        await p.locator(".gameRow button").nth(39).click();
        await button(p, "Explain").click();
        await expect(p.locator(".gradeConfidence")).toContainText("confidence");
        await expect(p.locator(".onBoard")).toHaveAttribute(
          "aria-label",
          "Mistake",
        );
      } else {
        expect(rows).toHaveLength(120);
        expect.soft(rows[63].explanation).toContain("mate in 3");
        expect.soft(rows[63].explanation).toContain("b4");
        expect(rows[63].san).toBe("Rd1");
        expect.soft(rows[63].grade).toBe("Miss");
        expect.soft(rows[63].best.san).toBe("b5");
        expect.soft(rows[63].best.mate).toBe(-3);
        expect.soft(rows[62].grade).toBe("Mistake");
        expect.soft(rows[63].after).toBeLessThan(-400);
        await p.locator(".gameRow button").nth(63).click();
        await expect(p.getByText(/You had a forced mate in 3/)).toBeVisible();
        await button(p, "Explain").click();
        await expect(p.locator(".studyInner")).toContainText("b5 blocks");
        await expect(p.locator(".studyInner .line")).toContainText("b5");
      }
      await button(p, "First move").click();
    }
  });
}
test("import retries empty and truncated responses without losing games", async ({
  page: p,
}) => {
  const prefix = "https://api.chess.com/pub/player/tempo/games/";
  const month = prefix + new Date().toISOString().slice(0, 7).replace("-", "/");
  let index = 0,
    monthly = 0;
  await p.route(prefix + "**", (route) => {
    if (route.request().url() === month) {
      if (++monthly === 1)
        return route.fulfill({ status: 200, body: '{"games":[' });
      return route.fulfill({ json: { games: [] } });
    }
    if (route.request().url().endsWith("/pgn"))
      return route.fulfill({ status: 404 });
    if (++index === 1) return route.fulfill({ status: 204 });
    return route.fulfill({ json: { archives: [month] } });
  });
  await p.goto("/");
  await button(p, "Import games").click();
  await p.getByLabel("Chess.com username").fill("tempo");
  await p.locator("dialog .primary").click();
  await expect.poll(() => monthly).toBe(2);
  await expect(p.locator(".notice")).toBeHidden();
  expect(index).toBe(2);
  await expect(p.locator(".subheading h2 span")).toHaveText("0");
});
test("persistent incomplete archives preserve existing games and allow retry", async ({
  page: p,
}) => {
  await imported(p, "1. d4 d5 *");
  await p.locator(".studyTitle button").click();
  let requests = 0;
  await p.route("**/tempo/games/archives", (route) =>
    ++requests <= 3
      ? route.fulfill({ status: 200, body: "" })
      : route.fallback(),
  );
  await button(p, "Refresh").click();
  await expect(p.locator(".notice")).toContainText("incomplete data", {
    timeout: 9000,
  });
  await expect(p.locator(".card")).toHaveCount(1);
  await button(p, "Retry").click();
  await expect(p.locator(".notice")).toBeHidden();
  await expect(p.locator(".card")).toHaveCount(1);
  expect(requests).toBe(4);
});

test("review shows every classification in order with counts for each side", async ({
  page: p,
}) => {
  await imported(p, "1. f3 e5 2. g4 Qh4# 0-1");
  const grades = [
    "Brilliant",
    "Great",
    "Tricky",
    "Book",
    "Best",
    "Excellent",
    "Good",
    "Inaccuracy",
    "Mistake",
    "Miss",
    "Blunder",
  ];
  const breakdown = p.getByRole("region", { name: "Move classifications" });
  const rows = breakdown.locator(".gradeRow");
  await expect(rows.locator("span")).toHaveText(grades);
  const moves = p.locator(".gameRow button");
  const played = await moves
    .locator(".moveBadge")
    .evaluateAll((icons) =>
      icons.map((icon) => icon.getAttribute("aria-label")),
    );
  expect(played).toHaveLength(4);
  for (const [i, grade] of grades.entries()) {
    const row = rows.nth(i);
    const counts = [0, 1].map(
      (side) =>
        played.filter((name, ply) => ply % 2 === side && name === grade).length,
    );
    await expect(row.locator("b")).toHaveText(counts.map(String));
    await expect(row.locator(".moveBadge")).toHaveAttribute(
      "aria-label",
      grade,
    );
    if (counts[0] || counts[1]) await expect(row).toBeEnabled();
    else await expect(row).toBeDisabled();
  }
  for (const width of [1360, 375]) {
    await p.setViewportSize({ width, height: 880 });
    await expect(rows.last()).toBeVisible();
    expect(
      await breakdown.evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBe(true);
    if (process.env.TEMPO_SCREEN)
      await breakdown.screenshot({
        path: "test-results/grades-" + width + ".png",
      });
  }
  await button(p, "Collapse move classifications").click();
  await expect(rows.first()).toBeHidden();
  await button(p, "Show move classifications").click();
  await rows.nth(grades.indexOf(played[2]!)).click();
  await expect(moves.nth(played.indexOf(played[2]))).toHaveClass("here");
  await button(p, "First move").click();
  await expect(rows.last()).toBeVisible();
});

test("PGN games survive repeated refresh, JSON reconciliation and reload with their review", async ({
  page: p,
}) => {
  const prefix = "https://api.chess.com/pub/player/tempo/games/";
  const now = new Date().toISOString(),
    month = prefix + now.slice(0, 7).replace("-", "/");
  const uuid = "cbf7f026-0521-11f2-ba94-bc037701000f";
  const pgn = `[Event "Live Chess"]
[White "Tempo"]
[Black "Visitor"]
[WhiteElo "650"]
[BlackElo "700"]
[EndDate "${now.slice(0, 10).replaceAll("-", ".")}"]
[EndTime "${now.slice(11, 19)}"]
[TimeControl "600"]
[Result "0-1"]
[Link "https://www.chess.com/game/live/${uuid}"]

1. f3 e5 2. g4 Qh4# 0-1`;
  const record = {
    url: "https://www.chess.com/game/live/1234",
    uuid,
    pgn,
    end_time: Math.floor(Date.parse(now) / 1000),
    rules: "chess",
    time_class: "rapid",
    time_control: "600",
    rated: true,
    white: { username: "Tempo", rating: 650, result: "checkmated" },
    black: { username: "Visitor", rating: 700, result: "win" },
  };
  let state = 0;
  await p.route(prefix + "**", (r) => {
    const url = r.request().url();
    if (url.endsWith("/pgn"))
      return state === 3
        ? r.fulfill({ status: 503 })
        : r.fulfill({ body: pgn + "\n\n" + pgn });
    if (url === month)
      return r.fulfill({ json: { games: state >= 2 ? [record, record] : [] } });
    return r.fulfill({ json: { archives: state ? [month] : [] } });
  });
  await p.goto("/");
  await p.getByLabel("Stockfish engine").selectOption("Lite");
  await button(p, "Import games").click();
  await p.getByLabel("Chess.com username").fill("tempo");
  await p.locator("dialog .primary").click();
  await expect(p.locator(".card")).toHaveCount(1);
  await expect(p.locator(".card")).toContainText("Visitor");
  await p.locator(".card .soft").click();
  await p.getByText("Game summary").waitFor();
  await p.locator(".studyTitle button").click();
  const snapshot = async () => {
    const raw = await p.evaluate(() =>
      sessionStorage.getItem("tempo.session.v2")!,
    );
    return JSON.parse(strFromU8(gunzipSync(strToU8(raw, true))));
  };
  const initial = await snapshot();
  expect(initial.games[0].pending).toBe(true);
  expect(initial.reviews).toHaveLength(1);
  for (state = 1; state <= 3; state++) {
    await button(p, "Refresh").click();
    await expect(button(p, "Refresh")).toBeEnabled();
    await expect(p.locator(".notice")).toBeHidden();
    await expect(p.locator(".card")).toHaveCount(1);
    await expect(p.getByText("View review")).toBeVisible();
    const saved = await snapshot();
    expect(saved.games).toHaveLength(1);
    expect(saved.games[0].id).toBe(initial.games[0].id);
    expect(saved.reviews).toEqual(initial.reviews);
    if (state >= 2)
      expect(saved.games[0]).toMatchObject({
        archiveUrl: record.url,
        reason: "Checkmate",
        rated: true,
      });
  }
  await p.reload();
  await expect(p.locator(".card")).toHaveCount(1);
  await expect(p.getByText("View review")).toBeVisible();
});

test("Deep review takes priority over another game and resumes the earlier review", async ({
  page: p,
}) => {
  await p.goto("/");
  await p.getByLabel("Stockfish engine").selectOption("Lite");
  const open = async (i: number) =>
    p.locator(".card").nth(i).locator(".soft").click();
  const progress = p.locator(".reviewProgress progress");
  const done = () => progress.evaluate((el: HTMLProgressElement) => el.value);
  const back = () => p.locator(".studyTitle button").click();
  await open(0);
  await button(p, "Deep review").click();
  await expect.poll(done, { timeout: 15000 }).toBeGreaterThan(0);
  const before = await done();
  await back();
  await open(1);
  await button(p, "Deep review").click();
  await expect(p.getByText("Waiting for Stockfish")).toBeHidden({
    timeout: 2000,
  });
  await expect.poll(done, { timeout: 15000 }).toBeGreaterThan(0);
  await back();
  await open(0);
  await expect(button(p, "Deep review")).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(await done()).toBeGreaterThanOrEqual(before);
  await expect.poll(done, { timeout: 15000 }).toBeGreaterThan(before);
  await button(p, "Cancel review").click();
  await back();
  await open(1);
  await expect.poll(done, { timeout: 15000 }).toBeGreaterThan(1);
  await button(p, "Cancel review").click();
});
