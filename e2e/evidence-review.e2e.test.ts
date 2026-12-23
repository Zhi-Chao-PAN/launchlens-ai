import { readFile } from "node:fs/promises";
import { expect, test, type Page } from "@playwright/test";

test.use({ serviceWorkers: "block", reducedMotion: "reduce", locale: "en-US" });

async function openReview(page: Page) {
  await page.goto("/");
  await page.getByRole("dialog", { name: /quick start guide/i }).getByRole("button", { name: /get started/i }).click();
  return page.getByRole("region", { name: "Evidence review" });
}

test("evidence review works offline from a new hypothesis through conflict, decision, download and refresh", async ({ page, context }) => {
  const hypothesis = "Pilot teams will book their own review call";
  const note = "The synthetic participant booked a time during the trial.";
  const decision = "Keep both booking options for another sprint.";
  const next = "Ask the next group to choose a time unaided.";
  const review = await openReview(page);
  await review.getByRole("button", { name: /Built-in sample/ }).click();
  await expect(review.getByRole("button", { name: "Save decision" })).toHaveCount(0);
  await review.getByRole("button", { name: "Test a new hypothesis" }).last().click();
  const sends: string[] = [];
  page.on("request", (request) => {
    if (request.postData()?.includes("synthetic participant") || /\/api\/(generate|decision)/.test(request.url())) {
      sends.push(request.url());
    }
  });
  await context.setOffline(true);
  await review.getByLabel(/what do you expect/i).fill(hypothesis);
  await review.getByLabel("Source", { exact: true }).fill("Trial B");
  await review.getByLabel(/what did you observe/i).fill(note);
  await review.getByText("Supports", { exact: true }).click();
  await review.getByLabel("Weight").selectOption("strong");
  await review.getByRole("button", { name: "Save and review evidence" }).click();
  await expect(review.getByRole("textbox", { name: "Decision", exact: true })).toHaveValue("");
  await expect(review.getByText(note)).toBeVisible();
  await review.getByRole("button", { name: "Add another observation" }).click();
  await review.getByLabel("Source", { exact: true }).fill("TRIAL B");
  await review.getByLabel(/what did you observe/i).fill("The second trial needed a reminder.");
  await review.getByText("Challenges", { exact: true }).click();
  await review.getByRole("button", { name: "Save and review evidence" }).click();
  await expect(review.getByText(/signals disagree/i)).toBeVisible();
  await expect(review.getByText(/source labels repeat/i)).toBeVisible();
  await review.getByRole("textbox", { name: "Decision", exact: true }).fill(decision);
  await review.getByLabel("Next validation action").fill(next);
  const task = review.getByLabel("Linked execution task");
  await task.selectOption("task-2");
  const title = await task.locator("option:checked").innerText();
  await review.getByRole("button", { name: "Save decision" }).click();
  await expect(review.getByText(title, { exact: true })).toBeVisible();
  const downloading = page.waitForEvent("download");
  await review.getByRole("button", { name: "Download private notes" }).click();
  const text = await readFile(await (await downloading).path(), "utf8");
  for (const fragment of [hypothesis, note, decision, next, title, "Reviewed", "Challenges"]) {
    expect(text).toContain(fragment);
  }
  expect(text).not.toContain("5 founder interviews");
  expect(sends).toEqual([]);
  await context.setOffline(false);
  await page.reload();
  await expect(review.getByText("Decision recorded")).toBeVisible();
  await expect(review.getByText(decision, { exact: false })).toBeVisible();
  const board = page.getByRole("region", { name: /validation loop/i });
  await expect(board.getByRole("group", { name: new RegExp(hypothesis) })).toBeVisible();
  await review.getByRole("button", { name: "Add another observation" }).click();
  await review.getByLabel("Source", { exact: true }).fill("Trial C");
  await review.getByLabel(/what did you observe/i).fill("Third trial used a shared calendar.");
  await review.getByText("Neutral", { exact: true }).click();
  await review.getByRole("button", { name: "Save and review evidence" }).click();
  await expect(review.getByText(/changed since the last review/i)).toBeVisible();
  await expect(review.getByRole("textbox", { name: "Decision", exact: true })).toHaveValue(decision);
});

test("a mobile review keeps the draft across language changes and flags unavailable storage", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.addInitScript(() => {
    Storage.prototype.setItem = () => { throw new DOMException("No storage", "QuotaExceededError"); };
  });
  const review = await openReview(page);
  await expect(review.getByText(/storage is unavailable/i)).toBeVisible();
  await review.getByLabel(/what do you expect/i).fill("志愿者会主动预约下一轮试用");
  await page.getByRole("button", { name: /Language — English/ }).click();
  const zh = page.getByRole("region", { name: "证据复核" });
  await expect(zh.getByLabel(/你预计/)).toHaveValue("志愿者会主动预约下一轮试用");
  await zh.getByLabel("来源", { exact: true }).fill("访谈 B");
  await zh.getByLabel(/你实际观察/).fill("用户暂时无法确认参加的时间。");
  await zh.getByText("中性", { exact: true }).click();
  await zh.getByRole("button", { name: "保存并复核证据" }).click();
  await expect(zh.getByText(/还没有观察能支持/)).toBeVisible();
  await expect(zh.getByText(/离开前请下载记录/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});
