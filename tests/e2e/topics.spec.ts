import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";

for (const width of [320, 1440])
  test(
    "topics and levels through the library at " + width,
    async ({ page }) => {
      test.setTimeout(60000);
      await page.setViewportSize({ width, height: 844 });
      const state = await organizationFixture(page);
      const original = structuredClone(state.tables.knowledge_items);
      const entries = [
        ["chủ đề", "旅", "Du lịch", "topics"],
        ["cấp độ", "HSK 3", "Sơ cấp", "levels"],
      ] as const;
      const button = (name: string) =>
        page.getByRole("button", { name, exact: true });
      const fits = async () =>
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      for (const [kind, input, final] of entries) {
        await page.goto("/library");
        await page
          .getByRole("link", { name: "Quản lý " + kind, exact: true })
          .click();
        const field = page.getByLabel("Tên " + kind, { exact: true });
        await field.fill(input);
        await button("Tạo " + kind).click();
        await button("Chỉnh sửa " + input.replace(" ", "")).click();
        await field.fill(final);
        await button("Lưu thay đổi").click();
        await expect(button("Xóa " + final)).toBeVisible();
        await fits();
      }
      await page.goto("/library/items/" + state.first.id);
      await page.getByText("Gắn chủ đề, cấp độ & tags", { exact: true }).click();
      for (const [, , name] of entries) {
        const box = page.getByRole("checkbox", { name, exact: true });
        await box.check();
        await expect(box).toBeEnabled();
        await expect(box).toBeChecked();
      }
      await page.goto("/library");
      await expect(page.locator(".topic-grid")).toContainText("Du lịch");
      await expect(
        page.locator(".level-chip", { hasText: "Sơ cấp" }),
      ).toBeVisible();
      await fits();
      await page.screenshot({
        path: test.info().outputPath("library.png"),
        fullPage: true,
      });
      await page.locator(".topic-tile", { hasText: "Du lịch" }).click();
      await expect(page).toHaveURL(/collection=/);
      await page.locator(".library-filter-panel summary").click();
      await page.getByRole("checkbox", { name: "Sơ cấp", exact: true }).check();
      await expect(page).toHaveURL(/tag=/);
      await page.reload();
      await expect(page.locator(".knowledge-list li")).toHaveCount(1);
      await expect(page.locator(".knowledge-list")).toContainText("漢字 日本");
      await page.goto("/library");
      await page.locator(".level-chip", { hasText: "Sơ cấp" }).click();
      await expect(page).toHaveURL(/tag=/);
      await expect(page.locator(".knowledge-list li")).toHaveCount(1);
      for (const [, , name, path] of entries) {
        await page.goto("/library/" + path);
        await button("Xóa " + name).click();
        await button("Xác nhận xóa").click();
        await expect(button("Xóa " + name)).toHaveCount(0);
      }
      expect(state.tables.knowledge_items).toEqual(original);
    },
  );
