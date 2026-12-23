import { expect, test, type Page } from "@playwright/test";

test.use({ reducedMotion: "reduce", locale: "en-US" });

const examples = [
  { name: "B2B SaaS activation", sources: ["5 founder interviews", "Prototype walkthrough"] },
  { name: "Clinic admin copilot", sources: ["Clinic workflow shadowing"] },
  { name: "Creator commerce", sources: ["Landing-page message test"] },
];

async function openWorkspace(page: Page) {
  await page.goto("/");
  const tour = page.getByRole("dialog", { name: /quick start guide/i });
  await tour.getByRole("button", { name: /get started/i }).click();
  await expect(tour).toBeHidden();
}

async function openFirstHypothesis(page: Page) {
  const card = page.getByRole("group", { name: /the buyer values speed from idea to action/i });
  await expect(card).toBeVisible();
  const review = card.getByRole("button", { name: /^(Review|查看)$/ });
  if (await review.isVisible()) await review.click();
  return card;
}

for (const [language, label] of [["English", "Built-in sample"], ["中文", "内置样例"]]) {
  test(`each example identifies its own evidence rows in ${language}`, async ({ page }) => {
    await openWorkspace(page);
    if (language === "中文") {
      await page.getByRole("button", { name: /Language — English/ }).click();
      await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    }
    for (const example of examples) {
      await page.getByRole("button", { name: example.name, exact: true }).click();
      const card = await openFirstHypothesis(page);
      const rows = card.getByRole("list", { name: /^(Evidence items|证据列表)$/ }).getByRole("listitem");
      await expect(rows).toHaveCount(example.sources.length);
      for (const source of example.sources) {
        const row = rows.filter({ has: page.getByText(source, { exact: true }) });
        await expect(row).toBeVisible();
        await expect(row.getByText(label, { exact: true })).toBeVisible();
      }
      if (example.name === "B2B SaaS activation") {
        await page.getByRole("button", { name: /Full evidence view|完整证据视图/ }).click();
        const claims = page.getByRole("list", { name: /^(Evidence-grounded claims|证据支撑的主张)$/ });
        await expect(claims.getByRole("listitem", { name: `5 founder interviews [${label}]` })).toBeVisible();
      }
    }
  });
}

test("sample attribution survives refresh and JSON import alongside a user's matching source", async ({ page }, testInfo) => {
  const source = "5 founder interviews";
  const note = "Synthetic check: a rehearsal crew preferred the printed cue sheet.";
  await openWorkspace(page);
  const card = await openFirstHypothesis(page);
  await card.getByRole("button", { name: "Add evidence", exact: true }).click();
  await card.getByRole("textbox", { name: /^Source/i }).fill(source);
  await card.getByRole("textbox", { name: /^Observation/i }).fill(note);
  await card.getByRole("button", { name: "Record", exact: true }).click();
  const rows = card.getByRole("list", { name: "Evidence items" }).getByRole("listitem");
  const userRow = rows.filter({ hasText: note });
  const sampleRow = rows.filter({ hasText: "Four founders preferred a weekly prioritized fix list" });
  async function expectMixedSources() {
    await expect(rows.filter({ has: page.getByText(source, { exact: true }) })).toHaveCount(2);
    await expect(userRow).toBeVisible();
    await expect(userRow.getByText("Built-in sample", { exact: true })).toHaveCount(0);
    await expect(sampleRow.getByText("Built-in sample", { exact: true })).toBeVisible();
  }
  await expectMixedSources();
  await page.reload();
  // Wait for the saved expansion. Clicking the server-rendered Review button
  // while the board hydrates can collapse the very card we just restored.
  await expectMixedSources();

  const downloading = page.waitForEvent("download");
  await page.getByTitle("Download JSON file", { exact: true }).click();
  const backup = testInfo.outputPath("mixed-evidence.json");
  await (await downloading).saveAs(backup);
  await page.getByRole("button", { name: "Clinic admin copilot", exact: true }).click();
  await expect(rows).toContainText(["Clinic workflow shadowing"]);
  const choosing = page.waitForEvent("filechooser");
  await page.getByTitle("Import JSON workspace", { exact: true }).click();
  await (await choosing).setFiles(backup);
  await page.getByRole("dialog").getByRole("button", { name: "Import", exact: true }).click();
  await expectMixedSources();
});
