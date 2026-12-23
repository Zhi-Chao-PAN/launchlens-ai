import { expect, test } from "@playwright/test";
import { exampleWorkspaces } from "../src/lib/launchlens/example-workspaces";
import { createExecutionState } from "../src/lib/launchlens/execution";

test("the validation board enforces the saved hypothesis limits for clicks and Enter", async ({ page }) => {
  const { input, workspace: example } = exampleWorkspaces[0];
  const workspace = {
    ...example,
    assumptions: Array.from({ length: 23 }, (_, i) => `Synthetic rehearsal hypothesis ${i + 1}`),
  };
  const snapshot = { input, workspace, execution: createExecutionState(workspace), savedAt: workspace.generatedAt };
  await page.addInitScript((snapshot) => {
    localStorage.setItem("launchlens.currentWorkspace.v1", JSON.stringify(snapshot));
    localStorage.setItem("launchlens-onboarding-dismissed", "1");
  }, snapshot);
  await page.goto("/");

  const board = page.getByRole("region", { name: /validation loop/i });
  const cards = board.locator("[data-experiment-article]");
  await expect(cards).toHaveCount(23);
  await board.getByRole("button", { name: "New hypothesis", exact: true }).click();
  const draft = board.getByPlaceholder("What assumption do you want to validate?");
  const add = board.getByRole("button", { name: "Add hypothesis", exact: true });
  const atLimit = "Synthetic rehearsal observation ".padEnd(2000, "x");
  await draft.fill(atLimit + "x");
  await expect(board.getByRole("alert")).toHaveText(/2000 characters/);
  await expect(add).toBeDisabled();
  await draft.press("Enter");
  await expect(cards).toHaveCount(23);

  await draft.fill(atLimit);
  await add.click();
  await expect(cards).toHaveCount(24);
  await board.getByRole("heading", { name: /validation loop/i }).click();
  await page.keyboard.press("Control+n");
  await expect(board.getByRole("alert")).toHaveText(/24 hypotheses/);
  await draft.fill("Another rehearsal hypothesis");
  await draft.press("Enter");
  await expect(add).toBeDisabled();
  await expect(cards).toHaveCount(24);
});
