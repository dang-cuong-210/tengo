import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId } from "./fixture";

for (const width of [320, 1440])
  test("bulk classification at " + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await organizationFixture(page);
    let calls = 0;
    await page.route("**/rest/v1/rpc/bulk_knowledge_edit", async (route) => {
      calls++;
      const args = route.request().postDataJSON();
      expect(args.p_language_id).toBe(jaId);
      expect(args.p_action).toBe("add_topic");
      expect(args.p_target).toBe(state.collection2.id);
      expect(args.p_ids.sort()).toEqual(
        state.tables.knowledge_items
          .filter((i) => i.language_id === jaId)
          .map((i) => i.id)
          .sort(),
      );
      if (calls === 1)
        return route.fulfill({
          status: 409,
          json: { code: "42501", message: "test failure" },
        });
      return route.fulfill({ status: 200, json: 3 });
    });
    await page.goto("/library/category/all");
    await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
    await page.getByRole("checkbox", { name: "Chọn: English" }).check();
    await expect(page.getByText("Đã chọn 1 mục")).toBeVisible();
    await page.getByRole("button", { name: "Chọn tất cả kết quả" }).click();
    await expect(page.getByText("Đã chọn 3 mục")).toBeVisible();
    await page
      .getByLabel("Thao tác", { exact: true })
      .selectOption("add_topic");
    await page
      .getByLabel("Chủ đề", { exact: true })
      .selectOption(state.collection2.id);
    await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
    expect(calls).toBe(0);
    await expect(
      page.getByText("Xác nhận thêm vào chủ đề: Ôn tập cho 3 mục?"),
    ).toBeVisible();
    await page.getByRole("button", { name: "Xác nhận cập nhật" }).click();
    await expect(page.getByRole("alert")).toContainText("Không thể cập nhật");
    await expect(page.getByText("Đã chọn 3 mục")).toBeVisible();
    await page.getByRole("button", { name: "Xác nhận cập nhật" }).click();
    await expect(
      page.getByRole("status").filter({ hasText: "Đã cập nhật 3 mục." }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Chọn nhiều", exact: true }),
    ).toBeVisible();
    expect(calls).toBe(2);
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  });
