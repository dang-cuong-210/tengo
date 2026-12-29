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
  test("quick jump only offers items in the current filtered result and preserves back navigation", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    const state = await organizationFixture(page);
    const [first, second, third] = state.tables.knowledge_items;
    for (const item of [first, second, third]) item.favorite_at = "2026-12-20T00:00:00Z";
    second.attributes = { reading: "zhōng wén" };
    const excluded = { ...first, id: crypto.randomUUID(), title: "Không yêu thích",
      normalized_title: "không yêu thích", favorite_at: null };
    state.tables.knowledge_items.push(excluded);
    await page.goto("/library/category/vocabulary?favorite=1&sort=oldest");
    await page.locator(`a.knowledge-row[href="/library/items/${first.id}"]`).tap();
    await expect(page.getByRole("heading", {name: String(first.title), exact: true})).toBeVisible();
    const nav = page.getByRole("navigation", {name: "Chuyển kiến thức"});
    const jump = nav.getByRole("button", {name: "Chọn nhanh mục"});
    await jump.tap();
    await expect(jump).toHaveAttribute("aria-expanded", "true");
    const select = nav.getByRole("combobox", {name: "Đi đến mục"});
    await expect(select.locator("option")).toHaveCount(3);
    await expect(select).toHaveValue(first.id);
    expect(await select.locator("option").allTextContents()).toEqual([
      "1 · " + first.title, "2 · " + second.title, "3 · " + third.title,
    ]);
    const search = nav.getByRole("searchbox", {name: "Tìm mục đã tải"});
    await search.fill("Không yêu thích");
    await expect(select).toBeDisabled();
    await expect(select.locator("option")).toHaveText("Không có mục khớp");
    await search.fill("chu han");
    await expect(select.locator("option")).toHaveText(["1 · " + first.title]);
    await expect(select).toHaveValue(first.id);
    await search.fill("TIENG TRUNG");
    await expect(select.locator("option")).toHaveText(["Chọn mục phù hợp", "2 · " + second.title]);
    await search.fill("zhong wen");
    await expect(select.locator("option")).toHaveText(["Chọn mục phù hợp", "2 · " + second.title]);
    await search.fill(String(third.title).toUpperCase());
    await expect(select.locator("option")).toHaveText(["Chọn mục phù hợp", "3 · " + third.title]);
    await expect(select).toHaveValue("");
    await search.fill("");
    await expect(select.locator("option")).toHaveCount(3);
    await expect(select).toHaveValue(first.id);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await search.fill(String(third.title));
    await select.selectOption(third.id);
    await expect(page.getByRole("heading", {name: String(third.title), exact: true})).toBeVisible();
    await expect(nav.getByText("3 / 3", {exact: true})).toBeVisible();
    await expect(nav.getByRole("combobox", {name: "Đi đến mục"})).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(/\/library\/category\/vocabulary\?favorite=1&sort=oldest$/);
    expect(state.requests.every(request => request.method === "GET" || request.method === "HEAD")).toBe(true);
  });
  test("quick jump loads the next result page without changing the current slide", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 844 });
    const state = await organizationFixture(page);
    const first = state.first;
    const more = Array.from({length:32}, (_, i) => ({
      ...first, id: crypto.randomUUID(), title: "More " + i, normalized_title: "more " + i,
      created_at: new Date(Date.UTC(2026, 11, 4, 0, 0, i)).toISOString(),
      attributes: {reading: "More " + i},
    }));
    state.tables.knowledge_items.push(...more);
    await page.goto("/library/category/vocabulary?sort=oldest");
    await page.locator(`a.knowledge-row[href="/library/items/${first.id}"]`).tap();
    await expect(page.getByRole("heading", {name:String(first.title), exact:true})).toBeVisible();
    const nav = page.getByRole("navigation", {name:"Chuyển kiến thức"});
    await nav.getByRole("button", {name:"Chọn nhanh mục"}).tap();
    const select = nav.getByRole("combobox", {name:"Đi đến mục"});
    await expect(select.locator("option")).toHaveCount(30);
    const search = nav.getByRole("searchbox", {name:"Tìm mục đã tải"});
    await search.fill("MORE 31");
    await expect(select).toBeDisabled();
    await nav.getByRole("button", {name:"Tải thêm mục", exact:true}).tap();
    await expect(search).toHaveValue("MORE 31");
    await expect(select.locator("option")).toHaveText(["Chọn mục phù hợp", "35 · More 31"]);
    await expect(select).toBeEnabled();
    await expect(select).toHaveValue("");
    await expect(page.getByRole("heading", {name:String(first.title), exact:true})).toBeVisible();
    await expect(nav.getByRole("button", {name:"Tải thêm mục", exact:true})).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await select.selectOption(more[31].id);
    await expect(page.getByRole("heading", {name:more[31].title, exact:true})).toBeVisible();
    await expect(nav.getByText("35 / 35", {exact:true})).toBeVisible();
    expect(state.requests.every(request => request.method === "GET" || request.method === "HEAD")).toBe(true);
  });
});
