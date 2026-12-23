import { expect, test, type Locator, type Page } from "@playwright/test";

async function isVisible(locator: Locator, timeout = 1_000): Promise<boolean> {
  try {
    await expect(locator).toBeVisible({ timeout });
    return true;
  } catch {
    return false;
  }
}

async function dismissQuickStart(page: Page): Promise<void> {
  const quickStart = page.getByRole("dialog", { name: /quick start guide/i });
  if (await isVisible(quickStart, 3_000)) {
    await page.getByRole("button", { name: /get started/i }).click();
    await expect(quickStart).toBeHidden();
  }
}

async function generateWorkspaceAndWaitForValidationLoop(
  page: Page,
): Promise<Locator> {
  await page.goto("/");
  await dismissQuickStart(page);

  const validationLoop = page.getByRole("region", { name: /validation loop/i });

  if (!(await isVisible(validationLoop))) {
    const generateWorkspace = page.getByRole("button", {
      name: /generate workspace/i,
    });
    await expect(generateWorkspace).toBeVisible({ timeout: 30_000 });
    await generateWorkspace.click();
  }

  await expect(validationLoop).toBeVisible({ timeout: 30_000 });
  await expect(
    page.getByRole("heading", { name: /validation loop/i }),
  ).toBeVisible();
  await dismissQuickStart(page);
  return validationLoop;
}

test("a founder's custom hypothesis, evidence and decision survive a refresh", async ({ page }) => {
  const idea = "A rehearsal planner for volunteer theatre crews to compare stage layouts.";
  const audience = "Volunteer stage managers";
  const hypothesis = "A printed cue sheet will shorten the lighting rehearsal";
  const source = "Synthetic rehearsal walkthrough";
  const observation = "The simulated crew finished the cue check without a second layout.";
  const decision = "Pilot the printed sheet at the next rehearsal.";

  await page.goto("/");
  await dismissQuickStart(page);
  const ideaField = page.getByRole("textbox", { name: /^Product idea/i });
  const audienceField = page.getByRole("textbox", { name: /^Target audience/i });
  await ideaField.fill(idea);
  await audienceField.fill(audience);

  const generation = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/generate" && response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Generate workspace", exact: true }).click();
  const response = await generation;
  expect(response.status()).toBe(200);
  const result = await response.json();
  expect(result).toMatchObject({ mode: "demo", usedFallback: false, workspace: { provider: "mock" } });
  const summary = page.getByText(result.workspace.summary, { exact: true });
  await expect(summary).toBeVisible();

  const board = page.getByRole("region", { name: /validation loop/i });
  await board.getByRole("button", { name: "New hypothesis", exact: true }).click();
  await board.getByPlaceholder("What assumption do you want to validate?").fill(hypothesis);
  await board.getByRole("button", { name: "Add hypothesis", exact: true }).click();
  const card = board.getByRole("group", { name: hypothesis });
  await card.getByRole("button", { name: "Add evidence", exact: true }).click();
  await card.getByRole("textbox", { name: /^Source/i }).fill(source);
  await card.getByRole("textbox", { name: /^Observation/i }).fill(observation);
  await card.getByRole("button", { name: "Record", exact: true }).click();
  const evidence = card.getByRole("list", { name: "Evidence items" });
  await expect(evidence).toContainText(observation);
  const decisionField = card.getByRole("textbox", { name: /^Decision/i });
  await decisionField.fill(decision);
  await expect(decisionField).toHaveValue(decision);

  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.reload();
  await expect(card).toBeVisible();
  await expect(evidence).toContainText(source);
  await expect(evidence).toContainText(observation);
  await expect(decisionField).toHaveValue(decision);
  await expect(ideaField).toHaveValue(idea);
  await expect(audienceField).toHaveValue(audience);
  await expect(summary).toBeVisible();
  expect(errors).toEqual([]);
});

test.describe("Validation board power-user features", () => {
  test("bulk paste records each evidence row and timeline event together", async ({ page }) => {
    const board = await generateWorkspaceAndWaitForValidationLoop(page);
    const card = board.getByRole("group", { name: /the buyer values speed from idea to action/i });
    await card.getByRole("button", { name: "Add evidence", exact: true }).click();
    const rows = card.getByRole("list", { name: "Evidence items" }).getByRole("listitem");
    await expect(rows).toHaveCount(2);
    await card.getByRole("button", { name: "Bulk paste", exact: true }).click();
    const batch = card.getByRole("textbox", { name: /^Paste evidence/i });
    const lines = Array.from({ length: 7 }, (_, i) => `Trial ${i + 1} - Synthetic observation ${i + 1}`);
    await batch.fill(lines.join("\n"));
    await card.getByRole("button", { name: "Add all", exact: true }).click();
    await expect(card.getByRole("alert")).toHaveText("Maximum 8 evidence items per hypothesis.");
    await expect(batch).toHaveValue(lines.join("\n"));
    await expect(rows).toHaveCount(2);

    await batch.fill(lines.slice(0, 2).join("\n"));
    await card.getByRole("button", { name: "Add all", exact: true }).click();
    await expect(rows).toHaveCount(4);
    await expect(rows.filter({ hasText: "Synthetic observation 1" })).toHaveCount(1);
    await expect(rows.filter({ hasText: "Synthetic observation 2" })).toHaveCount(1);
    await expect(card.getByText("Evidence added", { exact: true })).toHaveCount(2);
  });

  test("advanced search supports exclusion and filters cards", async ({
    page,
  }) => {
    const validationLoop = await generateWorkspaceAndWaitForValidationLoop(page);
    const search = page.getByPlaceholder(/search/i);
    await expect(search).toBeVisible();

    await search.fill("speed -speed");
    await expect(validationLoop.locator("article")).toHaveCount(0);

    await search.fill("");
    await expect
      .poll(async () => validationLoop.locator("article").count())
      .toBeGreaterThan(0);
  });

  test("slash key focuses search input", async ({ page }) => {
    await generateWorkspaceAndWaitForValidationLoop(page);
    await page.getByRole("heading", { level: 1, name: /go-to-market workspace/i }).click();
    await page.keyboard.press("/");
    await expect(page.getByPlaceholder(/search/i)).toBeFocused();
  });

  test("keyboard hint bar mentions slash and command palette", async ({
    page,
  }) => {
    await generateWorkspaceAndWaitForValidationLoop(page);
    await expect(page.locator("kbd").filter({ hasText: /^\/$/ })).toBeVisible();
    await expect(page.getByText(/command palette/i)).toBeVisible();
  });
});
