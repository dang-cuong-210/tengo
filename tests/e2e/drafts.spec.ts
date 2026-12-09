import { test, expect, type Page } from "@playwright/test";
import { editorFixture } from "./editorFixture";
import { uid, jaId, enId } from "./fixture";
const otherUser = "77777777-7777-4777-8777-777777777777";
const key = (item = "new", user = uid, workspace = jaId) =>
  `tengo:knowledge-draft:v1:${user}:${workspace}:${item}`;
const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const sample = {
  kind: "vocabulary" as const,
  title: "木漏れ日",
  meaning: "Nắng qua tán lá",
  attributes: { reading: "こもれび" },
};
async function fill(
  page: Page,
  title = "日本 中文 English",
  meaning = "Nghĩa đang nhập",
) {
  await field(page, "Tiêu đề").fill(title);
  await field(page, "Nghĩa").fill(meaning);
}
async function go(page: Page, url?: string) {
  const accept = (dialog: import("@playwright/test").Dialog) =>
    void dialog.accept();
  page.on("dialog", accept);
  try {
    if (url) await page.goto(url);
    else await page.reload();
  } finally {
    page.off("dialog", accept);
  }
}
async function stored(page: Page, draftKey = key()) {
  return page.evaluate((k) => localStorage.getItem(k), draftKey);
}
test("draft reload restores incomplete multilingual fields and examples, including adding another example", async ({
  page,
}) => {
  await editorFixture(page);
  await page.goto("/library/new");
  await fill(page);
  await page.getByRole("button", { name: "Thêm ví dụ", exact: true }).click();
  await field(page, "Nội dung ví dụ 1").fill("学習中");
  await expect(page.getByRole("status")).toContainText("Đã lưu bản nháp");
  await go(page);
  await expect(
    page.getByRole("button", { name: "Khôi phục bản nháp" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await expect(field(page, "Tiêu đề")).toHaveValue("日本 中文 English");
  await expect(field(page, "Nội dung ví dụ 1")).toHaveValue("学習中");
  await page.getByRole("button", { name: "Thêm ví dụ", exact: true }).click();
  await field(page, "Nội dung ví dụ 2").fill("聞きながら学ぶ");
  const draft = JSON.parse((await stored(page))!).draft;
  expect(new Set(draft.examples.map((r: { id: string }) => r.id)).size).toBe(2);
});
test("draft survives closing its page and opening a new page in the same browser storage", async ({
  page,
  context,
}) => {
  await editorFixture(page);
  await page.goto("/library/new");
  await fill(page, "閉じても 中文", "Thiết bị này");
  await page.close();
  const reopened = await context.newPage();
  await editorFixture(reopened);
  await reopened.goto("/library/new");
  await reopened.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await expect(field(reopened, "Tiêu đề")).toHaveValue("閉じても 中文");
});
test("discard is explicit, cancel retains draft, confirm resets the form without database writes", async ({
  page,
}) => {
  const state = await editorFixture(page);
  await page.goto("/library/new");
  await fill(page);
  page.once("dialog", (d) => d.dismiss());
  await page.getByRole("button", { name: "Xóa bản nháp", exact: true }).click();
  expect(await stored(page)).not.toBeNull();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Xóa bản nháp", exact: true }).click();
  await expect(field(page, "Tiêu đề")).toHaveValue("");
  expect(await stored(page)).toBeNull();
  expect(state.rows).toHaveLength(0);
});
test("a successful save removes the create draft and does not offer it again", async ({
  page,
}) => {
  const state = await editorFixture(page);
  await page.goto("/library/new");
  await fill(page, "春", "Mùa xuân");
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "春", exact: true }),
  ).toBeVisible();
  expect(await stored(page)).toBeNull();
  expect(state.rows).toHaveLength(1);
  await page.goto("/library/new");
  await expect(
    page.getByRole("button", { name: "Khôi phục bản nháp" }),
  ).toHaveCount(0);
});
test("sign-out and a different authenticated account never reveal the previous account's draft", async ({
  page,
}) => {
  await editorFixture(page);
  await page.goto("/library/new");
  await fill(page, "Private account A", "Chỉ A");
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Đăng xuất" }).click();
  await expect(
    page.getByRole("heading", { name: "Chào mừng trở lại" }),
  ).toBeVisible();
  await editorFixture(page, { accountId: otherUser });
  await page.goto("/library/new");
  await expect(
    page.getByRole("button", { name: "Khôi phục bản nháp" }),
  ).toHaveCount(0);
  await expect(field(page, "Tiêu đề")).toHaveValue("");
  expect(await stored(page)).not.toBeNull();
  expect(await stored(page, key("new", otherUser))).toBeNull();
  await editorFixture(page);
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Khôi phục bản nháp" }),
  ).toBeVisible();
});
test("each workspace has an independent create draft", async ({ page }) => {
  await editorFixture(page);
  await page.goto("/library/new");
  await fill(page, "日本の下書き", "Nhật");
  await page.locator(".sidebar select").selectOption(enId);
  await expect(field(page, "Tiêu đề")).toHaveValue("");
  await fill(page, "English draft", "Anh");
  await page.locator(".sidebar select").selectOption(jaId);
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await expect(field(page, "Tiêu đề")).toHaveValue("日本の下書き");
  expect(
    JSON.parse((await stored(page, key("new", uid, enId)))!).draft.title,
  ).toBe("English draft");
});
test("each edited item has its own draft, separate from the create form", async ({
  page,
}) => {
  const state = await editorFixture(page, {
    seed: [sample, { ...sample, title: "春", meaning: "Mùa xuân" }],
  });
  const [a, b] = state.rows;
  await page.goto(`/library/items/${a.id}/edit`);
  await field(page, "Nghĩa").fill("A local");
  await go(page, `/library/items/${b.id}/edit`);
  await expect(field(page, "Nghĩa")).toHaveValue("Mùa xuân");
  await field(page, "Nghĩa").fill("B local");
  await go(page, `/library/items/${a.id}/edit`);
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await expect(field(page, "Nghĩa")).toHaveValue("A local");
  expect(JSON.parse((await stored(page, key(b.id)))!).draft.meaning).toBe(
    "B local",
  );
  expect(await stored(page)).toBeNull();
});
test("live duplicate preview reuses detection and opening the old item preserves the input draft", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  await page.goto("/library/new");
  await fill(page, sample.title, "Bản nhập chưa mất");
  const notice = page.getByRole("region", {
    name: "Kiến thức đã tồn tại",
    exact: true,
  });
  await expect(notice).toContainText(sample.meaning);
  await notice
    .getByRole("button", { name: "Quay lại chỉnh sửa bản nhập" })
    .click();
  await expect(field(page, "Tiêu đề")).toBeFocused();
  await notice.getByRole("link", { name: "Xem kiến thức đã có" }).click();
  await expect(
    page.getByRole("heading", { name: sample.title, exact: true, level: 1 }),
  ).toBeVisible();
  await page.goBack();
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await expect(field(page, "Nghĩa")).toHaveValue("Bản nhập chưa mất");
  expect(state.rows).toHaveLength(1);
  expect(
    state.requests.filter(
      (r) => r.method === "POST" && r.url.pathname.endsWith("/knowledge_items"),
    ),
  ).toHaveLength(0);
});
test("duplicate detection is workspace scoped and allows the same title in another workspace", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  await page.goto("/library/new");
  await page.locator(".sidebar select").selectOption(enId);
  await fill(page, sample.title, "English-owned");
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: sample.title, exact: true }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(2);
  expect(state.rows[1].language_id).toBe(enId);
});
test("restoring an old server revision requires choosing the server version", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  const item = state.rows[0];
  await page.goto(`/library/items/${item.id}/edit`);
  await field(page, "Nghĩa").fill("Local draft");
  item.meaning = "Server changed";
  item.updated_at = "2030-01-01T00:00:00.000Z";
  await go(page);
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  const conflict = page.getByRole("region", {
    name: "Xung đột dữ liệu",
    exact: true,
  });
  await expect(conflict).toContainText("Server changed");
  await expect(
    page.getByRole("button", { name: "Lưu kiến thức" }),
  ).toBeDisabled();
  await conflict
    .getByRole("button", { name: "Dùng bản server", exact: true })
    .click();
  await expect(field(page, "Nghĩa")).toHaveValue("Server changed");
  expect(await stored(page, key(item.id))).toBeNull();
  expect(
    state.requests.filter(
      (r) => r.method === "PATCH" && r.url.pathname.endsWith("knowledge_items"),
    ),
  ).toHaveLength(0);
});
test("explicitly keeping the draft rebases it and a later Save uses the reviewed server revision", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  const item = state.rows[0];
  await page.goto(`/library/items/${item.id}/edit`);
  await field(page, "Nghĩa").fill("My reviewed draft");
  item.meaning = "Other editor";
  item.updated_at = "2030-01-01T00:00:00.000Z";
  await go(page);
  await page.getByRole("button", { name: "Khôi phục bản nháp" }).click();
  await page
    .getByRole("button", {
      name: "Giữ bản nháp, đối chiếu phiên bản mới",
      exact: true,
    })
    .click();
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(page.locator("article")).toContainText("My reviewed draft");
  const patch = state.requests.find(
    (r) => r.method === "PATCH" && r.url.pathname.endsWith("/knowledge_items"),
  );
  expect(patch?.url.searchParams.get("updated_at")).toBe(
    "eq.2030-01-01T00:00:00.000Z",
  );
  expect(await stored(page, key(item.id))).toBeNull();
});
test("CAS rejects a server write occurring between preflight and PATCH without overwriting it", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  const item = state.rows[0];
  await page.goto(`/library/items/${item.id}/edit`);
  await field(page, "Nghĩa").fill("Local intent");
  state.beforeNextPatch(() => {
    item.meaning = "Concurrent winner";
    item.updated_at = "2031-01-01T00:00:00.000Z";
  });
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("region", { name: "Xung đột dữ liệu", exact: true }),
  ).toContainText("Concurrent winner");
  expect(item.meaning).toBe("Concurrent winner");
  await expect(field(page, "Nghĩa")).toHaveValue("Local intent");
  expect(await stored(page, key(item.id))).not.toBeNull();
});
test("a deleted server item retains a copyable local draft and cannot be recreated automatically", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  const item = state.rows[0];
  await page.goto(`/library/items/${item.id}/edit`);
  await field(page, "Nghĩa").fill("Recover this text");
  item.deleted_at = new Date().toISOString();
  await go(page);
  await expect(
    page.getByRole("region", {
      name: "Bản nháp của kiến thức không còn truy cập được",
    }),
  ).toContainText("Recover this text");
  await expect(page.getByRole("button", { name: "Lưu kiến thức" })).toHaveCount(
    0,
  );
  expect(state.rows).toHaveLength(1);
});
test("quota failure is visible, preserves typed content and still permits an explicit server save", async ({
  page,
}) => {
  const state = await editorFixture(page);
  await page.addInitScript(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k.startsWith("tengo:knowledge-draft:"))
        throw new DOMException("full", "QuotaExceededError");
      return original.call(this, k, v);
    };
  });
  await page.goto("/library/new");
  await fill(page, "Quota safe", "Giữ nguyên");
  await expect(page.getByRole("status")).toContainText(
    "Không thể lưu bản nháp",
  );
  await expect(field(page, "Tiêu đề")).toHaveValue("Quota safe");
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Quota safe", exact: true }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(1);
});
test("IME composition on mobile persists exact CJK input and suppresses premature submit/detection", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await editorFixture(page);
  await page.goto("/library/new");
  await field(page, "Nghĩa").fill("Nội dung chưa đồng bộ");
  const title = field(page, "Tiêu đề");
  await title.dispatchEvent("compositionstart");
  await title.fill("日本語 中文");
  await title.press("Enter");
  await page.waitForTimeout(500);
  expect(
    state.requests.filter((r) =>
      r.url.pathname.includes("find_knowledge_duplicates"),
    ),
  ).toHaveLength(0);
  expect(JSON.parse((await stored(page))!).draft.title).toBe("日本語 中文");
  await title.dispatchEvent("compositionend", { data: "日本語 中文" });
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "日本語 中文", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});
test("a newer local revision is retained when this tab saves its knowledge successfully", async ({
  page,
}) => {
  await editorFixture(page);
  await page.goto("/library/new");
  await fill(page, "Local tab", "My content");
  await page.evaluate((k) => {
    const doc = JSON.parse(localStorage.getItem(k)!);
    doc.revision = crypto.randomUUID();
    doc.draft.title = "Other tab";
    localStorage.setItem(k, JSON.stringify(doc));
  }, key());
  await field(page, "Nghĩa").fill("Not overwriting other tab draft");
  await expect(page.getByRole("status")).toContainText("tab khác");
  expect(JSON.parse((await stored(page))!).draft.title).toBe("Other tab");
  await page
    .getByRole("button", { name: "Lưu kiến thức", exact: true })
    .click();
  await expect(
    page.getByRole("link", { name: "Xem kiến thức đã lưu" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Lưu kiến thức", exact: true }),
  ).toBeDisabled();
  expect(JSON.parse((await stored(page))!).draft.title).toBe("Other tab");
});
