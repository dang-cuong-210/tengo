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

test("selecting visible results never silently includes unloaded pages", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await organizationFixture(page);
  for (let i = 0; i < 32; i++) {
    state.tables.knowledge_items.push({
      ...state.first,
      id: crypto.randomUUID(),
      title: "Bulk item " + i,
      normalized_title: "bulk item " + i,
      created_at: new Date(Date.UTC(2026, 11, 10, 0, i)).toISOString(),
    });
  }
  const expected = state.tables.knowledge_items
    .filter((i) => i.language_id === jaId)
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    .slice(0, 30)
    .map((i) => i.id)
    .sort();
  let calls = 0;
  await page.route("**/rest/v1/rpc/bulk_knowledge_edit", async (route) => {
    calls++;
    const args = route.request().postDataJSON();
    expect(args.p_ids.sort()).toEqual(expected);
    expect(args.p_action).toBe("level");
    expect(args.p_target).toBe(state.tag.id);
    await route.fulfill({ status: 200, json: 30 });
  });
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  const selectVisible = page.getByRole("button", {
    name: "Chọn mục đang hiển thị (30)",
    exact: true,
  });
  await selectVisible.click();
  await expect(page.getByText("Đã chọn 30 mục")).toBeVisible();
  await expect(selectVisible).toBeDisabled();
  await page.getByRole("button", { name: "Xem thêm", exact: true }).click();
  await expect(page.locator(".knowledge-list li")).toHaveCount(35);
  await expect(page.locator(".bulk-check input:checked")).toHaveCount(30);
  await expect(
    page.getByRole("button", {
      name: "Chọn mục đang hiển thị (35)",
      exact: true,
    }),
  ).toBeEnabled();
  await page.getByLabel("Cấp độ mới", { exact: true }).selectOption(state.tag.id);
  await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
  expect(calls).toBe(0);
  await expect(
    page.getByText("Xác nhận đổi cấp độ: N5 cho 30 mục?"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Xác nhận cập nhật" }).click();
  await expect(page.getByText("Đã cập nhật 30 mục.")).toBeVisible();
  expect(calls).toBe(1);
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
  ).toBe(true);
});
