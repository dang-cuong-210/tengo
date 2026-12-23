import { test, expect } from "@playwright/test";
import { editorFixture } from "./editorFixture";
import type { KnowledgeInput } from "../../src/lib/validation/knowledge";

const seed: KnowledgeInput[] = [
  { kind: "vocabulary", title: "春", meaning: "Mùa xuân", attributes: {} },
  { kind: "kanji", title: "森", meaning: "Rừng", attributes: {} },
  { kind: "grammar", title: "〜ながら", attributes: { pattern: "Vます + ながら", explanation: "Hai hành động đồng thời" } },
];
for (const width of [390, 1440]) {
  test("remember and restore vocabulary, kanji and grammar at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await editorFixture(page, { seed });
    const revisions = state.rows.map(row => row.updated_at);
    await page.goto("/library");
    for (const item of seed) {
      const button = page.getByRole("button", { name: "Đã nhớ: " + item.title, exact: true });
      await expect(button).toBeVisible();
      await button.click();
      await expect(button).toHaveCount(0);
    }
    await expect(page.locator(".library-all .category-count")).toHaveText("0");
    await page.getByRole("link", { name: "Đã nhớ", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Đã nhớ", exact: true })).toBeVisible();
    await page.reload();
    for (const item of seed) {
      const button = page.getByRole("button", { name: "Học lại: " + item.title, exact: true });
      await expect(button).toBeVisible();
      await button.click();
      await expect(button).toHaveCount(0);
    }
    await page.getByRole("link", { name: "Về thư viện" }).click();
    await expect(page.locator(".library-all .category-count")).toHaveText("3");
    expect(state.rows.map(row => row.updated_at)).toEqual(revisions);
    expect(state.rows.every(row => row.memorized_at === null && row.deleted_at === null)).toBe(true);
  });
}
