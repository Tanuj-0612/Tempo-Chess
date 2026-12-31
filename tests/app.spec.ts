import { test, expect } from "@playwright/test";
test("dashboard, review, analysis and return", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.log(e.message);
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Player menu" }).click();
  await page.getByText("Sample games", { exact: true }).last().click();
  await page.locator(".card").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.setViewportSize({ width: 390, height: 880 });
  await page.setViewportSize({ width: 1360, height: 930 });
  await page.getByLabel("Result", { exact: true }).selectOption("Loss");
  await expect(page.locator(".donut strong")).toHaveText("0%");
  await page.getByText("Clear all").click();
  await page.getByPlaceholder("Search opponent").fill("PawnStorm");
  await page
    .locator(".card")
    .first()
    .getByText(/Game Review|View review/)
    .click();
  await page.getByText("Game summary").waitFor();
  await page.getByRole("button", { name: "Start review" }).click();
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.locator(".moveBadge.onBoard")).toHaveCount(0);
  await page.getByText("Reveal").click();
  await page.getByText("Back to review").click();
  await page.locator(".tabs").getByText("Analysis").click();
  await page.locator(".line").first().waitFor();
  await page.locator(".line").first().click();
  await page.getByText("Return to game").click();
  await page.getByRole("button", { name: "Flip board" }).click();
  await page.locator(".studyTitle button").click();
  await expect(page.getByPlaceholder("Search opponent")).toHaveValue(
    "PawnStorm",
  );
  await page.reload();
  await expect(page.getByText("View review").first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("live import through the dialog", async ({ page }) => {
  test.skip(!process.env.TEMPO_LIVE, "Optional public API smoke test");
  page.on("pageerror", (e) => console.log(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Import games" }).click();
  await page.getByLabel("Chess.com username").fill("hikaru");
  await page.getByText("30 days", { exact: true }).last().click();
  await page.locator("dialog .primary").click();
  await page.locator(".account").getByText("hikaru").waitFor();
  await page.locator(".card").first().waitFor();
  await page.locator(".notice").waitFor({ state: "hidden" });
  const count = await page.locator(".subheading h2 span").textContent();
  console.log(count, "games");
  await page.locator(".card").first().locator(".soft").click();
  await page.getByRole("button", { name: "Cancel review" }).click();
  await page.getByText("Review cancelled.").waitFor();
  const then = Date.now();
  await page.getByRole("button", { name: "Retry review" }).click();
  await page.getByText("Game summary").waitFor();
  console.log("Review time", Date.now() - then);
  await page.locator(".studyTitle button").click();
  await page.locator(".notice").waitFor({ state: "hidden" });
  await page.getByText("View review").first().waitFor();
  await page.getByRole("button", { name: "Refresh", exact: true }).click();
  await page.locator(".notice").waitFor({ state: "hidden" });
  await expect(page.locator(".subheading h2 span")).toHaveText(count!);
  await page.getByRole("button", { name: "Player menu" }).click();
  await page.locator(".menu").getByText("Sample games").click();
  await page.locator(".account").getByText("Sample games").waitFor();
});

test("interactive board accepts legal moves and preserves alternatives", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByText("Analysis board", { exact: true }).click();
  const square = (sq: string) => page.locator('[data-square="' + sq + '"]');
  await square("e2").click();
  await square("e4").click();
  await expect(page.locator(".branch")).toContainText("e4");
  await square("c7").click();
  await square("c5").click();
  await expect(page.locator(".branch")).toContainText("c5");
  await page.keyboard.press("ArrowLeft");
  await square("e7").click();
  await square("e5").click();
  await expect(page.locator(".branch")).toContainText("e5");
  await expect(page.locator(".branch")).not.toContainText("c5");
  await page.locator(".line").first().waitFor();
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390);
  await page.getByText("Reset", { exact: true }).click();
  await expect(page.locator(".branch")).toHaveCount(0);
});

test("combined filters and empty state", async ({ page }) => {
  await page.goto("/");
  await page.locator(".account button").first().click();
  await page.locator(".menu").getByText("Sample games").click();
  await page.locator(".card").first().waitFor();
  await page.getByLabel("Color", { exact: true }).selectOption("Black");
  await page.getByLabel("Time control", { exact: true }).selectOption("Rapid");
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await page.getByLabel("Game type", { exact: true }).selectOption("Rated");
  await expect(page.locator(".card").first()).toBeVisible();
  await page.getByPlaceholder("Search opponent").fill("impossible_name");
  await expect(page.getByText("No matching games")).toBeVisible();
  await expect(page.locator(".donut strong")).toHaveText("—");
  await page.getByText("Clear filters").click();
  await expect(page.locator(".donut strong")).toHaveText("54.2%");
});

test("piece sounds follow legal moves, captures, castling and mute", async ({
  page,
}) => {
  const cues: string[] = [];
  await page.exposeFunction("heardCue", (name: string) => cues.push(name));
  await page.addInitScript(() => {
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      this.addEventListener(
        "playing",
        () => {
          (window as any).heardCue(this.currentSrc.split("/").pop());
        },
        { once: true },
      );
      return play.call(this);
    };
  });
  await page.goto("/");
  await page.getByText("Analysis board", { exact: true }).click();
  const sound = page.getByRole("button", { name: "Piece sounds" });
  const move = async (from: string, to: string) => {
    await page.locator('[data-square="' + from + '"]').click();
    await page.locator('[data-square="' + to + '"]').click();
  };
  await move("e2", "e5"); // illegal
  await move("e2", "e4");
  await expect.poll(() => cues).toEqual(["move.wav"]);
  await sound.click();
  await move("d7", "d5");
  await page.getByRole("button", { name: "Flip board" }).click();
  await sound.click();
  await move("e4", "d5");
  await expect.poll(() => cues).toEqual(["move.wav", "capture.wav"]);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => cues.length).toBe(3);
  await page.getByText("Reset", { exact: true }).click();
  for (const pair of ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1"]) {
    await move(pair.slice(0, 2), pair.slice(2));
  }
  await expect.poll(() => cues.at(-1)).toBe("castle.wav");
  await page.getByText("Reset", { exact: true }).click();
  for (const pair of [
    "a2a4",
    "h7h5",
    "a4a5",
    "h5h4",
    "a5a6",
    "h4h3",
    "a6b7",
    "h3g2",
    "b7a8",
  ]) {
    await move(pair.slice(0, 2), pair.slice(2));
  }
  await page.getByRole("button", { name: "Queen", exact: true }).click();
  await expect.poll(() => cues.at(-1)).toBe("promotion.wav");
  await page.getByText("Reset", { exact: true }).click();
  for (const pair of ["e2e4", "d7d5", "f1b5"]) {
    await move(pair.slice(0, 2), pair.slice(2));
  }
  await expect.poll(() => cues.at(-1)).toBe("check.wav");
  await page.getByText("Reset", { exact: true }).click();
  for (const pair of ["f2f3", "e7e5", "g2g4", "d8h4"]) {
    await move(pair.slice(0, 2), pair.slice(2));
  }
  await expect.poll(() => cues.at(-1)).toBe("mate.wav");
  await page.locator(".studyTitle button").click();
  await page
    .locator(".card")
    .first()
    .getByText("Analysis", { exact: true })
    .click();
  await page.getByRole("button", { name: "Next move" }).click();
  await expect.poll(() => cues.at(-1)).toBe("move.wav");
  await sound.click();
  await page.reload();
  await page.getByText("Analysis board", { exact: true }).click();
  await expect(sound).toHaveAttribute("aria-pressed", "false");
});

test("move ratings follow the played piece, including when the board flips", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByPlaceholder("Search opponent").fill("PawnStorm");
  const card = page.locator(".card").first();
  await card.getByText(/Game Review|View review/).click();
  await page.getByText("Game summary").waitFor();
  const badge = page.locator(".moveBadge.onBoard");
  const moves = page.locator(".moveList button");
  await expect(badge).toHaveCount(0);
  const destinations = [
    "e4",
    "e5",
    "f3",
    "d6",
    "c4",
    "g4",
    "c3",
    "g6",
    "e5",
    "d1",
    "f7",
    "e7",
    "d5",
  ];
  async function verify(i: number) {
    const square = page.locator('[data-square="' + destinations[i] + '"]');
    const label = await moves
      .nth(i)
      .locator(".moveBadge")
      .getAttribute("aria-label");
    await expect(square.locator(".onBoard")).toHaveAttribute(
      "aria-label",
      label!,
    );
    await expect(badge).toHaveCount(1);
    await expect(square.locator("[data-piece]")).toHaveAttribute(
      "data-piece",
      [
        "wP",
        "bP",
        "wN",
        "bP",
        "wB",
        "bB",
        "wN",
        "bP",
        "wN",
        "bB",
        "wB",
        "bK",
        "wN",
      ][i],
    );
    const s = (await square.boundingBox())!;
    const b = (await badge.boundingBox())!;
    expect((b.x + b.width / 2 - s.x) / s.width).toBeCloseTo(0.95, 1);
    expect((b.y + b.height / 2 - s.y) / s.height).toBeCloseTo(0.05, 1);
  }
  for (let i = 0; i < destinations.length; i++) {
    await moves.nth(i).click();
    await verify(i);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("button", { name: "Flip board" }).click();
  await moves.nth(9).click();
  await verify(9);

  await page.locator(".tabs").getByText("Analysis").click();
  await verify(9);
  await page.locator(".studyTitle button").click();
  await card.getByText("Analysis").click();
  await moves.nth(9).click();
  await verify(9);
  await page.locator('[data-square="c4"]').click();
  await page.locator('[data-square="b5"]').click();
  await expect(badge).toHaveCount(0);
  await page.getByText("Return to game").click();
  await verify(9);
});
