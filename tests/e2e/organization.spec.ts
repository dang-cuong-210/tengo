import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, enId, uid } from "./fixture";
test("CJK composition is not submitted while the IME is open", async ({
  page,
}) => {
  await organizationFixture(page);
  await page.goto("/library");
  const input = page.getByRole("searchbox");
  await input.dispatchEvent("compositionstart");
  await input.fill("漢");
  // Deliberately exceed the app debounce to prove composition suppresses it.
  await expect
    .poll(() => page.url(), { timeout: 600 })
    .toBe("http://127.0.0.1:5173/library");
  await page.waitForTimeout(400);
  await expect(page).not.toHaveURL(/q=/);
  await input.dispatchEvent("compositionend", { data: "漢" });
  await expect(page).toHaveURL(/q=%E6%BC%A2/);
});
for (const word of ["漢字", "中文", "English"])
  test(`CJK/English search reuses substring service: ${word}`, async ({
    page,
  }) => {
    await organizationFixture(page);
    await page.goto("/library");
    await page.getByRole("searchbox").fill(word);
    await expect(page).toHaveURL(new RegExp(`q=${encodeURIComponent(word)}`));
    await expect(page.locator(".knowledge-list li")).toHaveCount(1);
    await expect(page.locator(".knowledge-list")).toContainText(word);
  });
test("combined filters, URL refresh, detail return and browser Back", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto("/library");
  await page.getByText("Bộ lọc & sắp xếp", { exact: true }).click();
  await page
    .getByRole("combobox", { name: "Danh mục", exact: true })
    .selectOption("vocabulary");
  await page
    .getByRole("combobox", { name: "Chủ đề · Bộ sưu tập", exact: true })
    .selectOption(state.collection.id);
  await page.getByRole("checkbox", { name: "N5", exact: true }).check();
  await page.getByRole("checkbox", { name: "漢字", exact: true }).check();
  await page.getByRole("searchbox").fill("漢字");
  await expect(page.locator(".knowledge-list li")).toHaveCount(1);
  await expect(page).toHaveURL(/q=/);
  const results = page.url();
  const saved = new URL(results).searchParams;
  expect(saved.get("kind")).toBe("vocabulary");
  expect(saved.get("collection")).toBe(state.collection.id);
  expect(saved.getAll("tag").sort()).toEqual(
    [state.tag.id, state.tag2.id].sort(),
  );
  await page.reload();
  await expect(page.getByRole("searchbox")).toHaveValue("漢字");
  await page.locator(".knowledge-list a").click();
  await page.getByRole("link", { name: "Quay lại kết quả" }).click();
  await expect(page).toHaveURL(results);
  await page.locator("summary").click();
  await page.getByRole("checkbox", { name: "N5", exact: true }).uncheck();
  await expect(page).not.toHaveURL(results);
  await page.goBack();
  await expect(page).toHaveURL(results);
  await expect(
    page.getByRole("checkbox", { name: "N5", exact: true }),
  ).toBeChecked();
});
test("three sort orders operate on the server", async ({ page }) => {
  await organizationFixture(page);
  await page.goto("/library/category/all");
  await page.locator("summary").click();
  await expect(page.locator(".knowledge-row-title").first()).toHaveText(
    "English",
  );
  await page
    .getByRole("combobox", { name: "Sắp xếp", exact: true })
    .selectOption("oldest");
  await expect(page.locator(".knowledge-row-title").first()).toHaveText(
    "漢字 日本",
  );
  await page
    .getByRole("combobox", { name: "Sắp xếp", exact: true })
    .selectOption("updated");
  await expect(page.locator(".knowledge-row-title").first()).toHaveText(
    "漢字 日本",
  );
});
test("create, rename, recolor, duplicate and confirmed soft deletion of tags", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto("/library/tags");
  await page.getByLabel("Tên tag", { exact: true }).fill("旅行");
  await page.getByLabel("Màu tag").fill("#356b53");
  await page.getByRole("button", { name: "Tạo tag", exact: true }).click();
  await expect(page.locator(".metadata-list")).toContainText("旅行");
  await page.getByRole("button", { name: "Chỉnh sửa 旅行" }).click();
  await page.getByLabel("Tên tag", { exact: true }).fill("Travel");
  await page.getByLabel("Màu tag").fill("#d4ad65");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.locator(".metadata-list")).toContainText("Travel");
  expect(state.tables.tags.find((row) => row.name === "Travel")?.color).toBe(
    "#d4ad65",
  );
  await page.getByLabel("Tên tag", { exact: true }).fill("ｎ５");
  await page.getByRole("button", { name: "Tạo tag", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Tên này đã tồn tại");
  await page.getByRole("button", { name: "Xóa Travel", exact: true }).click();
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page.locator(".metadata-list")).toContainText("Travel");
  await page.getByRole("button", { name: "Xóa Travel", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(page.locator(".metadata-list")).not.toContainText("Travel");
  expect(
    state.tables.tags.find((row) => row.name === "Travel")?.deleted_at,
  ).toBeTruthy();
});
test("collection CRUD preserves original knowledge", async ({ page }) => {
  const state = await organizationFixture(page);
  await page.goto("/library/collections");
  await page.getByLabel("Tên bộ sưu tập").fill("旅");
  await page.getByLabel("Mô tả", { exact: true }).fill("日本 中文 English");
  await page
    .getByRole("button", { name: "Tạo bộ sưu tập", exact: true })
    .click();
  await expect(page.locator(".metadata-list")).toContainText("旅");
  await page.getByRole("button", { name: "Chỉnh sửa 旅" }).click();
  await page.getByLabel("Tên bộ sưu tập").fill("Du lịch");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.locator(".metadata-list")).toContainText("Du lịch");
  await page.getByRole("button", { name: "Xóa Nhật ngữ", exact: true }).click();
  await page.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(page.locator(".metadata-list")).not.toContainText("Nhật ngữ");
  expect(
    state.tables.knowledge_items.filter((row) => !row.deleted_at),
  ).toHaveLength(4);
  expect(state.tables.collection_items.every((row) => row.deleted_at)).toBe(
    true,
  );
});
test("many tags and collections can be attached and detached without duplicating items", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto(`/library/items/${state.first.id}`);
  await page.getByText("Gắn chủ đề, cấp độ & tags", { exact: true }).click();
  await page.getByLabel("Tìm tag đã có").fill("Ｎ５");
  await expect(
    page.getByRole("checkbox", { name: "N5", exact: true }),
  ).toBeVisible();
  await page.getByRole("checkbox", { name: "N5", exact: true }).uncheck();
  await expect(page.locator("article .library-tags")).not.toContainText("N5");
  await page.getByRole("checkbox", { name: "N5", exact: true }).check();
  await expect(page.locator("article .library-tags")).toContainText("N5");
  await page.getByRole("checkbox", { name: "Ôn tập", exact: true }).check();
  await expect(page.locator("article .detail-collections")).toContainText(
    "Ôn tập",
  );
  expect(state.tables.knowledge_items).toHaveLength(4);
  await page.getByRole("checkbox", { name: "Nhật ngữ", exact: true }).uncheck();
  await expect(page.locator("article .detail-collections")).not.toContainText(
    "Nhật ngữ",
  );
});
test("failed relationship writes restore the checkbox and original data", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto(`/library/items/${state.first.id}`);
  await page.getByText("Gắn chủ đề, cấp độ & tags", { exact: true }).click();
  state.failWrites("42501");
  await page.getByRole("checkbox", { name: "N5", exact: true }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(
    page.getByRole("checkbox", { name: "N5", exact: true }),
  ).toBeChecked();
  await expect(page.locator("article .library-tags")).toContainText("N5");
  state.failWrites();
  await page.getByRole("checkbox", { name: "N5", exact: true }).uncheck();
  await expect(page.locator("article .library-tags")).not.toContainText("N5");
});
test("manual collection positions persist and removal asks for confirmation", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto(`/library/collections/${state.collection.id}`);
  await page.getByText("Sắp xếp & gỡ kiến thức", { exact: true }).click();
  await page
    .getByRole("spinbutton", { name: "Vị trí của 漢字 日本" })
    .fill("20");
  await page
    .locator(".collection-position")
    .filter({ hasText: "漢字 日本" })
    .getByRole("button", { name: "Lưu vị trí" })
    .click();
  await expect(page.locator(".knowledge-row-title").first()).toHaveText(
    "中文 學",
  );
  await page.reload();
  await expect(page.locator(".knowledge-row-title").first()).toHaveText(
    "中文 學",
  );
  await page.getByText("Sắp xếp & gỡ kiến thức", { exact: true }).click();
  page.once("dialog", (dialog) => dialog.dismiss());
  await page
    .locator(".collection-position")
    .first()
    .getByRole("button", { name: "Gỡ khỏi bộ sưu tập" })
    .click();
  await expect(page.locator(".knowledge-list li")).toHaveCount(2);
  page.once("dialog", (dialog) => dialog.accept());
  await page
    .locator(".collection-position")
    .first()
    .getByRole("button", { name: "Gỡ khỏi bộ sưu tập" })
    .click();
  await expect(page.locator(".knowledge-list li")).toHaveCount(1);
});
test("workspace isolation clears cached metadata and rejects a foreign collection URL", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto("/library/tags");
  await expect(page.locator(".metadata-list")).toContainText("N5");
  await page.locator(".sidebar select").selectOption(enId);
  await expect(page.locator(".metadata-list")).not.toContainText("N5");
  await page.goto(`/library/collections/${state.collection.id}`);
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy bộ sưu tập" }),
  ).toBeVisible();
  for (const req of state.requests.filter((req) => req.method === "POST"))
    expect(req.body?.user_id).toBe(uid);
  expect(
    state.requests.some(
      (req) => req.url.searchParams.get("language_id") === `eq.${jaId}`,
    ),
  ).toBe(true);
  expect(
    state.requests.some(
      (req) => req.url.searchParams.get("language_id") === `eq.${enId}`,
    ),
  ).toBe(true);
});
test("write errors are Vietnamese and keep input for retry", async ({
  page,
}) => {
  const state = await organizationFixture(page);
  await page.goto("/library/tags");
  await page.getByLabel("Tên tag", { exact: true }).fill("Retry");
  state.failWrites("42501");
  await page.getByRole("button", { name: "Tạo tag", exact: true }).click();
  await expect(page.getByRole("alert")).not.toContainText("private internal");
  await expect(page.getByLabel("Tên tag", { exact: true })).toHaveValue(
    "Retry",
  );
  state.failWrites();
  await page.getByRole("button", { name: "Tạo tag", exact: true }).click();
  await expect(page.locator(".metadata-list")).toContainText("Retry");
});
for (const width of [320, 390, 1440])
  test(`organization responsive dark interface ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await organizationFixture(page);
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/library/tags");
    await expect(
      page.getByRole("heading", { name: "Tags", exact: true }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
    await page.goto("/library/category/all");
    await page.locator("summary").click();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    ).toBe(true);
  });

test("finds missing levels and topics, preserves filters, and reclassifies only matching items", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await organizationFixture(page);
  const english = state.tables.knowledge_items[2];
  const chinese = state.tables.knowledge_items[1];
  const levelOnly = {
    ...state.first,
    id: crypto.randomUUID(),
    title: "Custom level only",
    normalized_title: "custom level only",
  };
  const custom = {
    ...state.tag,
    id: crypto.randomUUID(),
    name: "Level: Sơ cấp",
    normalized_name: "level: sơ cấp",
  };
  state.tables.knowledge_items.push(levelOnly);
  state.tables.tags.push(custom);
  state.tables.knowledge_tags.push(
    {
      ...state.tables.knowledge_tags[0],
      id: crypto.randomUUID(),
      knowledge_item_id: levelOnly.id,
      tag_id: custom.id,
    },
    {
      ...state.tables.knowledge_tags[0],
      id: crypto.randomUUID(),
      knowledge_item_id: chinese.id,
      tag_id: state.tag2.id, // Ordinary tags are not levels.
    },
    {
      ...state.tables.knowledge_tags[0],
      id: crypto.randomUUID(),
      knowledge_item_id: english.id,
      deleted_at: "2026-12-20T00:00:00Z",
    },
  );
  state.tables.collection_items.push({
    ...state.tables.collection_items[0],
    id: crypto.randomUUID(),
    knowledge_item_id: english.id,
    deleted_at: "2026-12-20T00:00:00Z",
  });
  let calls = 0;
  await page.route("**/rest/v1/rpc/bulk_knowledge_edit", async (route) => {
    calls++;
    const args = route.request().postDataJSON();
    expect(args.p_ids).toEqual([english.id]);
    expect(args.p_language_id).toBe(jaId);
    expect(args.p_action).toBe("add_topic");
    expect(args.p_target).toBe(state.collection2.id);
    state.tables.collection_items.push({
      ...state.tables.collection_items[0],
      id: crypto.randomUUID(),
      knowledge_item_id: english.id,
      collection_id: state.collection2.id,
    });
    await route.fulfill({ status: 200, json: 1 });
  });
  await page.goto("/library");
  await page.getByRole("link", { name: "Chưa phân loại", exact: true }).click();
  await expect(page).toHaveURL(/missing=either/);
  const titles = page.locator(".knowledge-row-title");
  await expect(titles).toHaveCount(3);
  await expect(page.locator(".knowledge-list")).not.toContainText("漢字 日本");
  await expect(page.locator(".knowledge-list")).not.toContainText("Private workspace");
  await page.getByRole("searchbox").fill("English");
  await expect(page).toHaveURL(/q=English/);
  await expect(titles).toHaveText(["English"]);
  await page.getByRole("searchbox").fill("");
  await expect(titles).toHaveCount(3);

  await page.locator("summary").click();
  const filter = page.getByRole("combobox", { name: "Tình trạng phân loại" });
  await filter.selectOption("level");
  await expect(page).toHaveURL(/missing=level/);
  await expect(titles).toHaveCount(2);
  await expect(page.locator(".knowledge-list")).toContainText("中文 學");
  await expect(page.locator(".knowledge-list")).not.toContainText("Custom level only");
  await filter.selectOption("topic");
  await expect(titles).toHaveCount(2);
  await expect(page.locator(".knowledge-list")).toContainText("Custom level only");
  await expect(page.locator(".knowledge-list")).not.toContainText("中文 學");
  await filter.selectOption("both");
  await expect(titles).toHaveText(["English"]);
  await page.reload();
  await expect(titles).toHaveText(["English"]);
  if (!(await filter.isVisible())) await page.locator("summary").click();
  await expect(filter).toHaveValue("both");
  await page.locator("summary").click();
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  await page.getByRole("button", { name: "Chọn tất cả kết quả" }).click();
  await expect(page.getByText("Đã chọn 1 mục")).toBeVisible();
  await page.getByLabel("Thao tác", { exact: true }).selectOption("add_topic");
  await page.getByLabel("Chủ đề", { exact: true }).selectOption(state.collection2.id);
  await page.getByRole("button", { name: "Áp dụng", exact: true }).click();
  expect(calls).toBe(0);
  await page.getByRole("button", { name: "Xác nhận cập nhật" }).click();
  await expect(page.getByRole("heading", { name: "Không có mục nào thiếu phân loại" })).toBeVisible();
  expect(calls).toBe(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Bỏ lọc phân loại", exact: true }).click();
  await expect(page).not.toHaveURL(/missing=/);
  await expect(page.getByRole("heading", { name: "Chủ đề", exact: true })).toBeVisible();
});
