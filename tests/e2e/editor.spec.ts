import { test, expect, type Page } from "@playwright/test";
import { editorFixture } from "./editorFixture";
import { uid, jaId, enId } from "./fixture";
function editorControl(
  page: Page,
  name: string | RegExp,
  options: { exact?: boolean } = {},
) {
  return page.getByRole(
    typeof name === "string" && ["Loại kiến thức", "Định dạng"].includes(name)
      ? "combobox"
      : "textbox",
    { name, exact: options.exact },
  );
}
const sample = {
  kind: "vocabulary" as const,
  title: "木漏れ日",
  meaning: "Nắng qua tán lá",
  notes: "Một khoảnh khắc đẹp",
  attributes: {
    reading: "こもれび",
    part_of_speech: ["Danh từ"],
    examples: [{ text: "木漏れ日が美しい。", translation: "Nắng thật đẹp." }],
  },
};
async function common(page: Page, title = "春", meaning = "Mùa xuân") {
  await editorControl(page, "Tiêu đề", { exact: true }).fill(title);
  await editorControl(page, /^Nghĩa/).fill(meaning);
}
test("create vocabulary from Home, multiple examples, detail, edit and exact count invalidation", async ({
  page,
}) => {
  const state = await editorFixture(page);
  await page.goto("/library");
  await expect(page.locator(".library-all .category-count")).toHaveText("0");
  await page.getByRole("link", { name: "Thêm mới", exact: true }).click();
  await common(page, "木漏れ日", "Nắng qua tán lá");
  await editorControl(page, "Cách đọc", { exact: true }).fill("こもれび");
  await editorControl(page, "Từ loại", { exact: true }).fill("Danh từ\n名詞");
  await page.getByRole("button", { name: "Thêm ví dụ" }).click();
  await editorControl(page, "Nội dung ví dụ 1", { exact: true }).fill(
    "木漏れ日が美しい。",
  );
  await editorControl(page, "Bản dịch 1", { exact: true }).fill(
    "Nắng thật đẹp.",
  );
  await page.getByRole("button", { name: "Thêm ví dụ" }).click();
  await editorControl(page, "Nội dung ví dụ 2", { exact: true }).fill(
    "日本語 中文 English",
  );
  await editorControl(page, "Ghi chú", { exact: true }).fill(
    "Ghi chú đa ngôn ngữ",
  );
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(
    page.getByRole("heading", { name: "木漏れ日", exact: true }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(1);
  expect(
    (state.rows[0].attributes as { examples: unknown[] }).examples,
  ).toHaveLength(2);
  await page.getByRole("link", { name: "Chỉnh sửa", exact: true }).click();
  await expect(editorControl(page, "Cách đọc", { exact: true })).toHaveValue(
    "こもれび",
  );
  await expect(editorControl(page, "Từ loại", { exact: true })).toHaveValue(
    "Danh từ\n名詞",
  );
  await expect(
    editorControl(page, "Nội dung ví dụ 2", { exact: true }),
  ).toHaveValue("日本語 中文 English");
  await editorControl(page, /^Nghĩa/).fill("Ý nghĩa đã cập nhật");
  await page.getByRole("button", { name: "Xóa ví dụ 1", exact: true }).click();
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(
    page.locator("article").getByText("Ý nghĩa đã cập nhật", { exact: true }),
  ).toBeVisible();
  expect(
    (state.rows[0].attributes as { examples: unknown[] }).examples,
  ).toHaveLength(1);
  await page.getByRole("link", { name: "Chỉnh sửa", exact: true }).click();
  await expect(editorControl(page, "Nghĩa", { exact: true })).toHaveValue(
    "Ý nghĩa đã cập nhật",
  );
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await page
    .getByRole("navigation", { name: "Điều hướng chính" })
    .getByRole("link", { name: "Library", exact: true })
    .click();
  await expect(page.locator(".library-all .category-count")).toHaveText("1");
  for (const request of state.requests.filter(
    (r) =>
      r.url.pathname.endsWith("knowledge_items") &&
      ["POST", "PATCH"].includes(r.method),
  )) {
    if (request.method === "POST") {
      expect(request.body?.user_id).toBe(uid);
      expect(request.body?.language_id).toBe(jaId);
    } else {
      expect(request.url.searchParams.get("user_id")).toBe(`eq.${uid}`);
      expect(request.url.searchParams.get("language_id")).toBe(`eq.${jaId}`);
    }
  }
});
const variants = [
  {
    kind: "grammar",
    title: "〜ながら",
    label: "Ngữ pháp",
    fields: {
      "Cấu trúc": "Vます + ながら",
      "Giải thích": "Hai hành động đồng thời",
    },
    meaning: "",
  },
  {
    kind: "kanji",
    title: "森",
    label: "Kanji",
    fields: {
      "Âm On": "シン",
      "Âm Kun": "もり",
      "Bộ thủ": "木",
      "Số nét": "12",
    },
    meaning: "Rừng",
  },
  {
    kind: "hanzi",
    title: "學",
    label: "Hán tự",
    fields: {
      Pinyin: "xué",
      "Giản thể": "学",
      "Phồn thể": "學",
      "Số nét": "16",
    },
    meaning: "Học",
  },
  {
    kind: "phrase",
    title: "Thank you",
    label: "Cụm từ",
    fields: { "Cách đọc": "thank you", "Ngữ cảnh": "Khi được giúp đỡ" },
    meaning: "Cảm ơn",
  },
  {
    kind: "note",
    title: "日本語 中文 English",
    label: "Ghi chú",
    fields: { "Nội dung": "  日本語\n中文\n**English**" },
    meaning: "",
  },
] as const;
for (const variant of variants)
  test(`create and prefill editor: ${variant.kind}`, async ({ page }) => {
    await editorFixture(page);
    await page.goto(`/library/category/${variant.kind}`);
    await page.getByRole("link", { name: "Thêm mới", exact: true }).click();
    await expect(editorControl(page, "Loại kiến thức")).toHaveValue(
      variant.kind,
    );
    await common(page, variant.title, variant.meaning);
    for (const [label, value] of Object.entries(variant.fields))
      await editorControl(page, label, { exact: true }).fill(value);
    if (variant.kind === "note")
      await editorControl(page, "Định dạng", { exact: true }).selectOption(
        "markdown",
      );
    await page.getByRole("button", { name: "Lưu kiến thức" }).click();
    await expect(
      page.getByRole("heading", { name: variant.title, exact: true }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Chỉnh sửa", exact: true }).click();
    for (const [label, value] of Object.entries(variant.fields))
      await expect(editorControl(page, label, { exact: true })).toHaveValue(
        value,
      );
    await expect(editorControl(page, "Loại kiến thức")).toBeDisabled();
  });
test("Vietnamese validation prevents writes and handles blank examples and invalid strokes", async ({
  page,
}) => {
  const state = await editorFixture(page);
  await page.goto("/library/new");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Tiêu đề: Không được để trống.",
  );
  await expect(page.getByRole("alert")).toBeFocused();
  await common(page);
  // Duplicate lookup is a read-only POST RPC. Force it to run so this test
  // proves validation blocks writes even when background lookup has completed.
  await expect
    .poll(
      () =>
        state.requests.filter(
          (r) =>
            r.method === "POST" &&
            r.url.pathname.endsWith("/rpc/find_knowledge_duplicates"),
        ).length,
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Thêm ví dụ" }).click();
  await editorControl(page, "Bản dịch 1", { exact: true }).fill("Chỉ bản dịch");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Ví dụ 1 — nội dung: Không được để trống.",
  );
  await page.getByRole("button", { name: "Xóa ví dụ 1" }).click();
  await editorControl(page, "Loại kiến thức").selectOption("kanji");
  await editorControl(page, "Số nét", { exact: true }).fill("65");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText("Số nét:");
  expect(
    state.requests.filter(
      (r) =>
        !["GET", "HEAD", "OPTIONS"].includes(r.method) &&
        !(
          r.method === "POST" &&
          r.url.pathname.endsWith("/rpc/find_knowledge_duplicates")
        ),
    ),
  ).toHaveLength(0);
  expect(state.rows).toHaveLength(0);
});
test("canonical duplicate check and race-time unique error are clear and never overwrite", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] });
  await page.goto("/library/new");
  await common(page, sample.title, "Another meaning");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText("đã tồn tại");
  await expect(
    page.getByRole("link", { name: "Xem kiến thức đã có" }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(1);
  expect(
    state.requests.filter(
      (r) => r.url.pathname.endsWith("knowledge_items") && r.method === "POST",
    ),
  ).toHaveLength(0);
  state.failWrites("23505");
  await editorControl(page, "Tiêu đề", { exact: true }).fill("新しい言葉");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText("đã tồn tại");
  await expect(editorControl(page, "Tiêu đề", { exact: true })).toHaveValue(
    "新しい言葉",
  );
  expect(state.rows).toHaveLength(1);
});
test("permission errors preserve the form; retry succeeds with one insert", async ({
  page,
}) => {
  const state = await editorFixture(page);
  state.failWrites("42501");
  await page.goto("/library/new");
  await common(page);
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("alert")).toContainText("không có quyền");
  await expect(editorControl(page, "Tiêu đề", { exact: true })).toHaveValue(
    "春",
  );
  await expect(page.getByRole("alert")).not.toContainText("private database");
  state.failWrites();
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(
    page.getByRole("heading", { name: "春", exact: true }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(1);
});
test("saving state disables repeat submission and cancel while duplicate preflight runs", async ({
  page,
}) => {
  const state = await editorFixture(page);
  state.holdDuplicate();
  await page.goto("/library/new");
  await common(page);
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(page.getByRole("button", { name: "Đang lưu…" })).toBeDisabled();
  await expect(
    page.getByRole("button", { name: "Hủy", exact: true }),
  ).toBeDisabled();
  state.releaseDuplicate();
  await expect(
    page.getByRole("heading", { name: "春", exact: true }),
  ).toBeVisible();
  expect(state.rows).toHaveLength(1);
});
test("delete requires confirmation, supports cancel, and invalidates counts and missing detail", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] }),
    id = state.rows[0].id;
  await page.goto("/library");
  await expect(page.locator(".library-all .category-count")).toHaveText("1");
  await page.locator(".knowledge-row").first().click();
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Xóa kiến thức này?" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
  expect(state.rows[0].deleted_at).toBeNull();
  await page.getByRole("button", { name: "Xóa", exact: true }).click();
  await dialog.getByRole("button", { name: "Xác nhận xóa" }).click();
  await expect(
    page.getByRole("heading", { name: "Chưa có kiến thức", exact: true }),
  ).toBeVisible();
  expect(state.rows[0].deleted_at).not.toBeNull();
  expect(state.requests.some((r) => r.method === "DELETE")).toBe(false);
  await page.getByRole("link", { name: "Thư viện", exact: true }).click();
  await expect(page.locator(".library-all .category-count")).toHaveText("0");
  await page.goto(`/library/items/${id}`);
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy kiến thức" }),
  ).toBeVisible();
});
test("cross-workspace edit is hidden, create stays in selected workspace, and cancel keeps original data", async ({
  page,
}) => {
  const state = await editorFixture(page, { seed: [sample] }),
    id = state.rows[0].id;
  await page.goto(`/library/items/${id}/edit`);
  await editorControl(page, /^Nghĩa/).fill("Unsaved");
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  await expect(page.getByText(sample.meaning, { exact: true })).toBeVisible();
  expect(state.rows[0].meaning).toBe(sample.meaning);
  await page.locator(".sidebar select").selectOption(enId);
  await expect.poll(() => state.settings.active_language_id).toBe(enId);
  await expect(page.locator(".sidebar select")).toHaveValue(enId);
  await page.goto(`/library/items/${id}/edit`);
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy kiến thức" }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Lưu kiến thức" })).toHaveCount(
    0,
  );
  await page.goto("/library/new");
  await common(page, "Morning", "Buổi sáng");
  await page.getByRole("button", { name: "Lưu kiến thức" }).click();
  await expect(
    page.getByRole("heading", { name: "Morning", exact: true }),
  ).toBeVisible();
  expect(state.rows[1].language_id).toBe(enId);
  expect(state.rows[0].language_id).toBe(jaId);
});
for (const width of [320, 390, 430, 1440])
  test(`editor mobile controls, long form scrolling and dark theme at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await editorFixture(page);
    await page.goto("/library/new?kind=grammar");
    await expect(
      page.getByRole("heading", { name: "Thêm kiến thức" }),
    ).toBeVisible();
    expect(
      await editorControl(page, "Tiêu đề", { exact: true }).evaluate((el) =>
        parseFloat(getComputedStyle(el).fontSize),
      ),
    ).toBeGreaterThanOrEqual(16);
    await common(page, "〜ながら", "Vừa… vừa…");
    await editorControl(page, "Cấu trúc", { exact: true }).fill(
      "Vます + ながら",
    );
    await editorControl(page, "Giải thích", { exact: true }).fill(
      "Hai hành động đồng thời.\n".repeat(20),
    );
    await page.getByRole("button", { name: "Thêm ví dụ" }).click();
    await editorControl(page, "Nội dung ví dụ 1", { exact: true }).fill(
      "聞きながら学ぶ",
    );
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await page.getByRole("button", { name: "Lưu kiến thức" }).click();
    await expect(
      page.getByRole("heading", { name: "〜ながら", exact: true }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  });
