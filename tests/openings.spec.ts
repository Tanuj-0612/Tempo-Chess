import { test, expect, Page } from "@playwright/test";
import { Chess } from "chess.js";
import { lessons } from "../src/lessons";

const button = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true });
async function open(page: Page) {
  await page.goto("/");
  await page.locator(".card").first().waitFor();
  await button(page, "Openings").click();
  await expect(page.locator(".opCard")).toHaveCount(12);
}
async function move(page: Page, from: string, to: string) {
  for (const sq of [from, to])
    await page.locator('[data-square="' + sq + '"]').click();
}
test("every local opening can be played on the training board", async ({
  request,
}) => {
  const lines = await (await request.get("/generated/openings.json")).json();
  expect(lines).toHaveLength(3865);
  const ids = new Set<string>();
  for (const line of lines) {
    const b = new Chess();
    for (const san of line.id.split(" ")) {
      if (b.move(san).san !== san) throw Error(line.id);
    }
    if (b.fen() !== line.final) throw Error(line.id);
    ids.add(line.id);
  }
  expect(ids.size).toEqual(lines.length);
  for (const [id, guide] of Object.entries(lessons)) {
    expect(ids.has(id)).toBe(true);
    expect(guide.notes).toHaveLength(id.split(" ").length);
  }
});
test("explore, practice and reschedule missed moves", async ({ page }) => {
  await open(page);
  await expect(page.locator(".openings .subheading")).toContainText("3,865");
  await button(page, "Next page").click();
  await button(page, "Previous page").click();
  await button(page, "Guided lessons").click();
  await expect(page.locator(".opCard")).toHaveCount(10);
  await button(page, "Guided lessons").click();
  await page.getByLabel("Search openings").fill("Amar Opening");
  const card = page.locator(".opCard").first();
  await card.getByLabel("Add favorite").click();
  await card.locator(".opCardBody").click();
  await button(page, "Hint").click();
  await expect(page.locator(".opCoach h2")).toHaveText("Play 1.Nh3");
  await move(page, "g1", "h3");
  await expect(page.locator(".opCoach")).toContainText("0 of 1");
  await button(page, "Review mistakes").click();
  await move(page, "g1", "h3");
  await expect(page.locator(".opCoach h2")).toHaveText("Position complete");
  await button(page, "Test").click();
  await expect(page.locator(".opCoach")).not.toContainText("Nh3");
  await expect(button(page, "Hint")).toHaveCount(0);
  await move(page, "g1", "f3");
  await expect(page.locator(".opWrong")).toBeVisible();
  await move(page, "g1", "h3");
  await expect(page.locator(".opCoach")).toContainText("Test finished");
  await button(page, "Try again").click();
  await move(page, "g1", "h3");
  await expect(page.locator(".opCoach")).toContainText("1 of 1");
  await page.reload();
  await button(page, "Openings").click();
  await button(page, "Favorites").click();
  await expect(page.locator(".opCard")).toHaveCount(1);
  await button(page, "My training").click();
  await expect(page.locator(".opGame")).toContainText("50% accuracy");
  await expect(page.locator(".opGame")).toContainText("20% mastery");
});
test("guided replies, variations, engine continuation, mobile layout", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await open(page);
  await page.evaluate(() => document.fonts.ready);
  if (process.env.TEMPO_SCREEN)
    await page.screenshot({ path: "test-results/explorer.png" });
  await page.locator(".opCardBody").first().click();
  await expect(page.locator(".opCoach")).toContainText("Play 1.e4");
  if (process.env.TEMPO_SCREEN)
    await page.screenshot({ path: "test-results/trainer.png" });
  await move(page, "e2", "e4");
  await expect(page.locator(".opCoach")).toContainText("Play 2.Nf3");
  await expect(page.locator(".opNotes")).toContainText("Black matches");
  await button(page, "Back to openings").click();
  await expect(page.locator(".opStats button").last()).toContainText("0");
  await page.locator(".opCardBody").first().click();
  await page.getByLabel("Play as").selectOption("black");
  await expect(page.locator(".opCoach")).toContainText("Play 1...e5");
  await move(page, "e7", "e5");
  await expect(page.locator(".opCoach")).toContainText("Play 2...Nc6");
  await page.setViewportSize({ width: 390, height: 870 });
  if (process.env.TEMPO_SCREEN)
    await page.screenshot({ path: "test-results/trainer-small.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  await button(page, "Play Stockfish").click();
  await expect(page.locator(".opCoach")).toContainText("Your move");
  await move(page, "c5", "b4");
  await expect(page.locator(".opCoach")).toContainText("2 plies");
  await button(page, "Random").click();
  await expect(page.locator(".opCoach")).toContainText("Random variation");
  await expect(page.locator(".opCoach")).toContainText("Your move");
  await button(page, "Learn").click();
  await page.locator("summary").click();
  await page.locator(".opBranches button").first().click();
  await page.locator(".opHeading .outline").click();
  if (process.env.TEMPO_SCREEN)
    await page.screenshot({ path: "test-results/explorer-small.png" });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  expect(errors).toEqual([]);
});
test("library matches and drill from a previous game", async ({ page }) => {
  await open(page);
  await button(page, "From my games").click();
  await expect(page.locator(".opHistory")).toContainText("left the catalog");
  await page.locator(".opHistory aside button").nth(1).click();
  await expect(page.locator(".opGame").first()).toBeVisible();
  await page.locator(".opHistory aside button").first().click();
  await button(page, "Retry position").first().click();
  await expect(page.locator(".opCoach")).toContainText("Your move");
  await expect(page.locator(".opNotation span").first()).toBeVisible();
  await button(page, "Back to openings").click();
  await button(page, "Practice line").first().click();
  await expect(page.locator(".opCoach")).toContainText("Your move");
});

test("direct link, playback, spaced recall and a one-move engine start", async ({
  page,
}) => {
  const now = new Date("2026-12-30T12:00:00Z");
  await page.clock.setFixedTime(now);
  await page.goto("/#openings");
  await page.locator(".account").getByText("Sample games").waitFor();
  await page.getByLabel("Search openings").fill("Amar Opening");
  await page.locator(".opCardBody").first().click();
  await button(page, "Learn").click();
  await button(page, "Next move").click();
  await expect(page.locator(".opCoach")).toContainText("Next review");
  await button(page, "Play Stockfish").click();
  await page.getByLabel("Play as").selectOption("black");
  await expect(page.getByLabel("Play as")).toHaveValue("black");
  await expect(page.locator(".opCoach")).toContainText("Your move");
  await button(page, "Back to openings").click();
  await button(page, "My training").click();
  await expect(button(page, "Review due (0)")).toBeDisabled();
  await page.clock.setFixedTime(new Date(+now + 86400000));
  await button(page, "My training").click();
  await button(page, "Review due (1)").click();
  await move(page, "g1", "h3");
  await expect(page.locator(".opCoach")).toContainText("40% mastery");
  await button(page, "Back to openings").click();
  await expect(button(page, "Review due (0)")).toBeDisabled();
  await button(page, "Games").click();
  await expect(
    page.getByRole("heading", { name: "Games", exact: true }),
  ).toBeVisible();
});
