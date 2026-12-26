import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, uid } from "./fixture";
import { compressedWorkbook } from "../fixtures/xlsxWorkbooks";

test("CSV import previews errors and duplicates, then writes only approved new records", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await organizationFixture(page);
  let writes = 0;
  await page.route("**/rest/v1/rpc/find_knowledge_duplicates*", async (route) => {
    const args = route.request().postDataJSON();
    expect(args).toMatchObject({ p_language_id: jaId, p_kind: "vocabulary" });
    await route.fulfill({ json: args.p_title === "English" ? [{ id: "existing" }] : [] });
  });
  await page.route("**/rest/v1/knowledge_items?*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    writes++;
    expect(route.request().postDataJSON()).toEqual([
      expect.objectContaining({ title: "猫", user_id: uid, language_id: jaId, meaning: "mèo" }),
      expect.objectContaining({ title: "犬", user_id: uid, language_id: jaId, meaning: "chó" }),
    ]);
    await route.fulfill({ status: 201, json: [{ id: "one" }, { id: "two" }] });
  });
  await page.goto("/library");
  await page.getByRole("link", { name: "Nhập Excel/CSV", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Nhập kiến thức" })).toBeVisible();
  await page.getByLabel("Chọn tệp Excel/CSV/TSV").setInputFiles({
    name: "tengo.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("title,meaning\n猫,mèo\n猫,lặp\nEnglish,tiếng Anh\n本,\n犬,chó"),
  });
  await expect(page.getByLabel("Dữ liệu nhập")).toHaveValue(/猫,mèo/);
  await page.getByRole("button", { name: "Kiểm tra và xem trước" }).click();
  await expect(page.getByRole("status")).toContainText("Sẵn sàng: 2 · Trùng: 2 · Lỗi: 1");
  expect(writes).toBe(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Xác nhận nhập 2 mục" }).click();
  await expect(page.getByRole("status")).toContainText("Đã nhập 2 mục.");
  expect(writes).toBe(1);
  await expect(page.getByRole("link", { name: "Phân loại kiến thức" })).toHaveAttribute("href", "/library/category/all?missing=either");
});

test("import conflict clears the confirmation and preserves input for a fresh check", async ({ page }) => {
  await organizationFixture(page);
  await page.route("**/rest/v1/rpc/find_knowledge_duplicates*", route => route.fulfill({ json: [] }));
  await page.route("**/rest/v1/knowledge_items?*", route => route.request().method() === "POST"
    ? route.fulfill({ status: 409, json: { code: "23505", message: "fixture conflict" } })
    : route.fallback());
  await page.goto("/library/import?kind=hanzi");
  await expect(page.getByLabel("Loại kiến thức")).toHaveValue("hanzi");
  const source = "title\tmeaning\tpinyin\n学\thọc\txué";
  await page.getByLabel("Dữ liệu nhập").fill(source);
  await page.getByRole("button", { name: "Kiểm tra và xem trước" }).click();
  await page.getByRole("button", { name: "Xác nhận nhập 1 mục" }).click();
  await expect(page.getByRole("alert")).toContainText("Lô nhập không được lưu");
  await expect(page.getByLabel("Dữ liệu nhập")).toHaveValue(source);
  await expect(page.getByRole("button", { name: "Xác nhận nhập 1 mục" })).toHaveCount(0);
});

test("compressed Excel workbook selects a sheet on iPhone layout and preserves original row numbers", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await organizationFixture(page);
  let writes = 0;
  await page.route("**/rest/v1/rpc/find_knowledge_duplicates*", route => {
    const args = route.request().postDataJSON();
    return route.fulfill({ json: args.p_title === "English" ? [{ id: "existing" }] : [] });
  });
  await page.route("**/rest/v1/knowledge_items?*", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    writes++;
    expect(route.request().postDataJSON()).toEqual([
      expect.objectContaining({ title: "学", meaning: "học", kind: "hanzi", attributes: expect.objectContaining({ pinyin: "xué", stroke_count: 8 }), user_id: uid, language_id: jaId }),
    ]);
    await route.fulfill({ status: 201, json: [{ id: "one" }] });
  });
  await page.goto("/library/import");
  await page.getByLabel("Chọn tệp Excel/CSV/TSV").setInputFiles({
    name: "tengo-multiple-language-worksheets.xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    buffer: Buffer.from(compressedWorkbook, "base64"),
  });
  await expect(page.getByLabel("Dữ liệu nhập")).toHaveValue(/猫,mèo/);
  await expect(page.getByLabel("Trang tính").locator("option")).toHaveCount(3);
  await page.getByRole("button", { name: "Kiểm tra và xem trước" }).click();
  await expect(page.getByRole("status")).toContainText("Sẵn sàng: 2 · Trùng: 1 · Lỗi: 0");
  await expect(page.getByText("Dòng 5: 犬")).toBeVisible();
  expect(writes).toBe(0);
  await page.getByLabel("Trang tính").selectOption({ label: "Công thức" });
  await expect(page.getByRole("alert")).toContainText("công thức");
  await expect(page.getByRole("button", { name: "Kiểm tra và xem trước" })).toBeDisabled();
  await page.getByLabel("Trang tính").selectOption({ label: "Hanzi" });
  await page.getByLabel("Loại kiến thức").selectOption("hanzi");
  await expect(page.getByLabel("Dữ liệu nhập")).toHaveValue(/学,học,xué,8/);
  await page.getByRole("button", { name: "Kiểm tra và xem trước" }).click();
  await expect(page.getByRole("status")).toContainText("Sẵn sàng: 1 · Trùng: 0 · Lỗi: 0");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Xác nhận nhập 1 mục" }).click();
  await expect(page.getByRole("status")).toContainText("Đã nhập 1 mục.");
  expect(writes).toBe(1);
});
