import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "block", reducedMotion: "reduce" });

for (const viewport of [
  { name: "desktop", width: 1440, height: 900 },
  { name: "mobile", width: 390, height: 844 },
]) {
  test(`the ${viewport.name} workspace is usable without external fonts`, async ({ page, context, baseURL }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height });
    const origin = new URL("/", baseURL).origin;
    const externalStylesAndFonts: string[] = [];
    const fontDownloads: string[] = [];
    await context.route(/^https?:\/\//, (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const type = request.resourceType();
      if (type === "font") fontDownloads.push(url.href);
      if (url.origin === origin) return route.continue();
      if (type === "font" || type === "stylesheet" ||
          url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
        externalStylesAndFonts.push(url.href);
      }
      return route.abort();
    });

    await page.goto("/");
    const tour = page.getByRole("dialog", { name: /quick start guide/i });
    await tour.getByRole("button", { name: /get started/i }).click();
    await expect(tour).toBeHidden();
    const heading = page.getByRole("heading", { name: "Go-to-market workspace", level: 1 });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveCSS("font-family", /system-ui|sans-serif/i);
    await expect(page.locator("header p.font-mono")).toHaveCSS("font-family", /monospace/i);

    const idea = page.getByRole("textbox", { name: /^product idea/i });
    if (viewport.name === "mobile") {
      await expect(idea).toBeHidden();
      await page.getByRole("button", { name: "Edit brief", exact: true }).click();
    }
    await idea.fill("A synthetic rehearsal planner for volunteer theatre crews.");
    await expect(idea).toHaveValue("A synthetic rehearsal planner for volunteer theatre crews.");
    const fits = await page.evaluate(async () => {
      await document.fonts.ready;
      return document.documentElement.scrollWidth <= document.documentElement.clientWidth;
    });
    expect(fits).toBe(true);
    expect(externalStylesAndFonts).toEqual([]);
    // The Next.js development toolbar may load its own same-origin font.
    if (process.env.PLAYWRIGHT_PRODUCTION) expect(fontDownloads).toEqual([]);
  });
}
