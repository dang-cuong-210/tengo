import { test, expect } from "@playwright/test";
import { editorFixture } from "./editorFixture";
import type { KnowledgeInput } from "../../src/lib/validation/knowledge";

const seed: KnowledgeInput[] = [
  { kind: "vocabulary", title: "春", meaning: "Mùa xuân", attributes: {} },
  { kind: "kanji", title: "森", meaning: "Rừng", attributes: {} },
  { kind: "grammar", title: "〜ながら", attributes: { pattern: "Vます + ながら", explanation: "Hai hành động đồng thời" } },
];
for (const width of [320, 390, 1440]) {
  test("favorite and unfavorite all knowledge kinds at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await editorFixture(page, { seed });
    const revisions = state.rows.map(row => row.updated_at);
    await page.goto("/library");
    for (const item of seed) {
      const button = page.getByRole("button", { name: "Yêu thích: " + item.title, exact: true });
      await expect(button).toBeVisible();
      await button.click();
      await expect(page.getByRole("button", { name: "Bỏ yêu thích: " + item.title, exact: true })).toHaveAttribute("aria-pressed", "true");
    }
    await expect(page.locator(".library-all .category-count")).toHaveText("3");
    await page.getByRole("link", { name: "Yêu thích", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Yêu thích", exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ôn yêu thích" })).toHaveAttribute("href", "/practice?favorite=1");
    await page.reload();
    await expect(page.getByRole("button", { name: "Bỏ yêu thích: 春", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Đã nhớ: 春", exact: true }).click();
    await expect(page.getByRole("button", { name: "Học lại: 春", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Bỏ yêu thích: 春", exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    for (const item of seed) {
      const button = page.getByRole("button", { name: "Bỏ yêu thích: " + item.title, exact: true });
      await button.click();
      await expect(button).toHaveCount(0);
    }
    await expect(page.getByRole("heading", { name: "Chưa có mục yêu thích" })).toBeVisible();
    expect(state.rows.map(row => row.updated_at)).toEqual(revisions);
    expect(state.rows.every(row => row.favorite_at === null && row.deleted_at === null)).toBe(true);
    expect(state.rows[0].memorized_at).not.toBeNull();
  });
}
