import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";

test.describe("mobile slide controls", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("long vocabulary details keep previous and next accessible without returning to the top", async ({ page }) => {
    const state = await organizationFixture(page);
    const [first, second] = state.tables.knowledge_items;
    for (const item of [first, second]) {
      item.notes = Array.from({length: 38}, (_, index) =>
        "Ghi chú " + (index + 1) + ": luyện tập từ vựng và ví dụ trong ngữ cảnh.").join("\n\n");
    }
    await page.goto("/library/category/vocabulary?sort=oldest");
    await page.locator(`a.knowledge-row[href="/library/items/${first.id}"]`).tap();
    await expect(page.getByRole("heading", {name: String(first.title), exact: true})).toBeVisible();
    const nav = page.getByRole("navigation", {name: "Chuyển kiến thức"});
    await expect(nav.getByText("1 / 3", {exact: true})).toBeVisible();
    await page.getByRole("heading", {name: "Ghi chú", exact: true}).evaluate(node => {
      node.scrollIntoView({block: "center", behavior: "auto"});
      window.scrollBy(0, 400);
    });
    await expect.poll(() => nav.evaluate(node => {
      const bar = node.getBoundingClientRect();
      const bottom = document.querySelector(".bottom-nav")!.getBoundingClientRect();
      return window.scrollY > 300 && bar.top >= 0 && bar.top < 30 && bar.bottom < bottom.top;
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await nav.getByRole("button", {name: "Mục tiếp theo"}).tap();
    await expect(page.getByRole("heading", {name: String(second.title), exact: true})).toBeVisible();
    await expect(nav.getByText("2 / 3", {exact: true})).toBeVisible();
    await nav.getByRole("button", {name: "Mục trước"}).tap();
    await expect(page.getByRole("heading", {name: String(first.title), exact: true})).toBeVisible();
    await page.goBack();
    await expect(page).toHaveURL(/\/library\/category\/vocabulary\?sort=oldest$/);
    expect(state.requests.every(request => request.method === "GET" || request.method === "HEAD")).toBe(true);
  });
});
