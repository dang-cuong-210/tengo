import { speechFixture, speechCalls } from "./speechFixture";
import { test, expect, type Page } from "@playwright/test";
import { fixture, uid, jaId, enId } from "./fixture";
import type { KnowledgeInput } from "../../src/lib/validation/knowledge";
const itemId = "44444444-4444-4444-8444-444444444444",
  collectionId = "55555555-5555-4555-8555-555555555555",
  tagId = "66666666-6666-4666-8666-666666666666";
const typedDetails: { input: KnowledgeInput; fields: string[] }[] = [
  {
    input: {
      kind: "grammar",
      title: "〜ながら",
      attributes: {
        pattern: "Vます + ながら",
        explanation: "Hai hành động đồng thời",
      },
    },
    fields: ["Cấu trúc", "Giải thích", "Hai hành động đồng thời"],
  },
  {
    input: {
      kind: "kanji",
      title: "森",
      meaning: "Rừng",
      attributes: {
        onyomi: ["シン"],
        kunyomi: ["もり"],
        radicals: ["木"],
        stroke_count: 12,
      },
    },
    fields: ["Âm On", "Âm Kun", "Bộ thủ", "Số nét", "シン", "もり"],
  },
  {
    input: {
      kind: "hanzi",
      title: "學",
      meaning: "Học",
      attributes: {
        pinyin: "xué",
        simplified: "学",
        traditional: "學",
        stroke_count: 16,
      },
    },
    fields: ["xué", "Giản thể", "Phồn thể", "Số nét"],
  },
  {
    input: {
      kind: "phrase",
      title: "Thank you",
      meaning: "Cảm ơn",
      attributes: { reading: "thank you", context: "Khi nhận được sự giúp đỡ" },
    },
    fields: ["Ngữ cảnh", "Khi nhận được sự giúp đỡ"],
  },
  {
    input: {
      kind: "note",
      title: "Nhật ký 日本 中文 English",
      attributes: {
        body: '<script>alert("unsafe")</script>\n**Markdown remains text**',
        format: "markdown",
      },
    },
    fields: ["Nội dung", "Ghi chú Markdown được hiển thị dưới dạng văn bản."],
  },
];
for (const { input, fields } of typedDetails)
  test(`type-specific detail: ${input.kind}`, async ({ page }) => {
    await libraryFixture(page, { detail: input });
    await page.goto(`/library/items/${itemId}`);
    await expect(
      page.getByRole("heading", { name: input.title, exact: true }),
    ).toBeVisible();
    for (const value of fields)
      await expect(
        page.locator("article").getByText(value, { exact: true }),
      ).toBeVisible();
    if (input.kind === "note") {
      await expect(
        page.locator(".detail-text").filter({ hasText: "<script>" }),
      ).toContainText('<script>alert("unsafe")</script>');
      await expect(page.locator("article script")).toHaveCount(0);
    }
  });
async function libraryFixture(
  page: Page,
  {
    many = false,
    error = false,
    empty = false,
    detail,
  }: {
    many?: boolean;
    error?: boolean;
    empty?: boolean;
    detail?: KnowledgeInput;
  } = {},
) {
  const foundation = await fixture(page);
  let fail = error;
  const common = {
    user_id: uid,
    language_id: jaId,
    created_at: "2026-12-01T10:00:00Z",
    updated_at: "2026-12-01T10:00:00Z",
    deleted_at: null,
  };
  const rows = Array.from(
    { length: empty ? 0 : many ? 35 : 1 },
    (_, index) => ({
      ...common,
      id: index
        ? `44444444-4444-4444-8444-${String(index).padStart(12, "0")}`
        : itemId,
      kind: "vocabulary",
      title: index ? `言葉 ${index}` : "木漏れ日",
      meaning: "Ánh nắng xuyên qua tán lá",
      notes: "Một khoảnh khắc bình yên.",
      attributes: {
        reading: "こもれび",
        part_of_speech: ["Danh từ"],
        examples: [
          {
            text: "木漏れ日が美しい。",
            translation: "Nắng xuyên tán lá thật đẹp.",
          },
        ],
      },
      normalized_title: "木漏れ日",
      search_vector: "",
    }),
  );
  if (detail && rows[0])
    Object.assign(rows[0], detail, {
      meaning: detail.meaning ?? "",
      notes: detail.notes ?? "",
    });
  const tables: Record<string, Record<string, unknown>[]> = {
    knowledge_items: rows,
    tags: empty
      ? []
      : [
          {
            ...common,
            id: tagId,
            name: "Thiên nhiên",
            color: null,
            normalized_name: "thiên nhiên",
          },
        ],
    collections: empty
      ? []
      : [
          {
            ...common,
            id: collectionId,
            name: "Nhật ngữ mỗi ngày",
            description: "Những điều nhỏ bé đáng nhớ.",
            sort_order: 0,
            normalized_name: "nhật ngữ mỗi ngày",
          },
        ],
    knowledge_tags: empty
      ? []
      : [
          {
            ...common,
            id: crypto.randomUUID(),
            knowledge_item_id: itemId,
            tag_id: tagId,
          },
        ],
    collection_items: empty
      ? []
      : [
          {
            ...common,
            id: crypto.randomUUID(),
            knowledge_item_id: itemId,
            collection_id: collectionId,
            position: 0,
          },
        ],
  };
  const requests: URL[] = [];
  await page.route("http://127.0.0.1:54321/rest/v1/**", async (route) => {
    const url = new URL(route.request().url()),
      table = url.pathname.split("/").at(-1)!;
    if (!(table in tables)) {
      await route.fallback();
      return;
    }
    requests.push(url);
    const headers = {
      "Content-Range": "*/0",
      "Access-Control-Expose-Headers": "Content-Range,X-Supabase-Api-Version",
      "X-Supabase-Api-Version": "2024-01-01",
    };
    if (fail) {
      await route.fulfill({
        status: 400,
        json: { code: "PGRST000", message: "fixture connection failure" },
        headers,
      });
      return;
    }
    let data = tables[table].filter((row) =>
      [...url.searchParams].every(([key, value]) =>
        ![
          "id",
          "user_id",
          "language_id",
          "kind",
          "knowledge_item_id",
          "collection_id",
        ].includes(key) || value.startsWith("eq.")
          ? ![
              "id",
              "user_id",
              "language_id",
              "kind",
              "knowledge_item_id",
              "collection_id",
            ].includes(key) || row[key] === value.slice(3)
          : value.startsWith("in.")
            ? value.slice(4, -1).split(",").includes(String(row[key]))
            : true,
      ),
    );
    if (
      url.searchParams.has("or") &&
      !url.searchParams.get("or")!.includes("木漏")
    )
      data = [];
    headers["Content-Range"] =
      `0-${Math.max(0, data.length - 1)}/${data.length}`;
    const offset = Number(url.searchParams.get("offset") ?? 0),
      limit = Number(url.searchParams.get("limit") ?? 100);
    data = data.slice(offset, offset + limit);
    if (route.request().headers().accept?.includes("object")) {
      if (!data.length) {
        await route.fulfill({
          status: 406,
          json: { code: "PGRST116", message: "No rows" },
          headers,
        });
        return;
      }
      await route.fulfill({ status: 200, json: data[0], headers });
      return;
    }
    await route.fulfill({ status: 200, json: data, headers });
  });
  return {
    ...foundation,
    requests,
    recover: () => {
      fail = false;
    },
  };
}
test("real counts, category navigation, full detail, tags and read-only collections", async ({
  page,
}) => {
  const state = await libraryFixture(page);
  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Thư viện", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Thêm mới", exact: true }),
  ).toHaveAttribute("href", "/library/new");
  await expect(page.locator(".library-all .category-count")).toHaveText("1");
  await page
    .locator(".library-category")
    .filter({
      has: page.getByRole("heading", { name: "Từ vựng", exact: true }),
    })
    .click();
  await expect(page.locator(".knowledge-row")).toHaveCount(1);
  await page.locator(".knowledge-row").click();
  await expect(
    page.getByRole("heading", { name: "木漏れ日", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Nắng xuyên tán lá thật đẹp.")).toBeVisible();
  await expect(
    page.locator("article").getByText("Thiên nhiên", { exact: true }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Nhật ngữ mỗi ngày/ }).click();
  await expect(page.locator(".knowledge-row")).toHaveCount(1);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Nhật ngữ mỗi ngày", exact: true }),
  ).toBeVisible();
  expect(
    state.requests.every(
      (url) =>
        url.searchParams.get("user_id") === `eq.${uid}` &&
        url.searchParams.get("language_id") === `eq.${jaId}`,
    ),
  ).toBe(true);
});
test("workspace switch removes old counts, items and Japanese-only categories", async ({
  page,
}) => {
  await libraryFixture(page);
  await page.goto("/library");
  await expect(page.locator(".library-all .category-count")).toHaveText("1");
  await page.locator(".sidebar select").selectOption(enId);
  await expect(page.locator(".library-all .category-count")).toHaveText("0");
  await expect(
    page.getByRole("heading", { name: "Kanji", exact: true }),
  ).toHaveCount(0);
  await expect(page.getByText("木漏れ日", { exact: true })).toHaveCount(0);
  await page.goto(`/library/items/${itemId}`);
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy kiến thức" }),
  ).toBeVisible();
});
test("search is debounced, keeps focus, handles Japanese and empty results", async ({
  page,
}) => {
  await libraryFixture(page);
  await page.goto("/library");
  const input = page.getByRole("searchbox", { name: "Tìm kiếm kiến thức" });
  await input.fill("木漏");
  await expect(
    page.getByRole("heading", { name: "Kết quả tìm kiếm" }),
  ).toBeVisible();
  await expect(input).toBeFocused();
  await expect(page.locator(".knowledge-row")).toHaveCount(1);
  await input.fill("absent");
  await expect(
    page.getByRole("heading", { name: "Chưa tìm thấy kiến thức" }),
  ).toBeVisible();
  await input.fill("");
  await expect(
    page.getByRole("heading", { name: "Mới thêm gần đây" }),
  ).toBeVisible();
});
test("category pagination and empty collection states", async ({ page }) => {
  await libraryFixture(page, { many: true });
  await page.goto("/library/category/vocabulary");
  await expect(page.locator(".knowledge-row")).toHaveCount(30);
  await page.getByRole("button", { name: "Xem thêm" }).click();
  await expect(page.locator(".knowledge-row")).toHaveCount(35);
  await expect(page.getByRole("button", { name: "Xem thêm" })).toHaveCount(0);
});
test("error retry and invalid deep links", async ({ page }) => {
  const state = await libraryFixture(page, { error: true });
  await page.goto("/library");
  await expect(page.getByRole("alert")).toBeVisible();
  state.recover();
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator(".library-all .category-count")).toHaveText("1");
  await page.goto("/library/category/unknown");
  await expect(
    page.getByRole("heading", { name: "Danh mục không tồn tại" }),
  ).toBeVisible();
  await page.goto("/library/items/invalid");
  await expect(
    page.getByRole("heading", { name: "Không tìm thấy kiến thức" }),
  ).toBeVisible();
});
for (const width of [320, 390, 430, 768, 1440])
  test(`library responsive, theme and detail actions at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ colorScheme: "dark" });
    await libraryFixture(page);
    await page.goto("/library");
    await expect(page.locator(".library-all .category-count")).toHaveText("1");
    await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (width < 720)
      expect(
        await page
          .locator(
            'section[aria-labelledby="categories-heading"] .library-category-grid',
          )
          .evaluate(
            (el) => getComputedStyle(el).gridTemplateColumns.split(" ").length,
          ),
      ).toBe(2);
    await page.goto(`/library/items/${itemId}`);
    await expect(page.getByRole("heading", { name: "木漏れ日" })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    await expect(
      page.getByRole("link", { name: "Chỉnh sửa", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Xóa", exact: true }),
    ).toBeVisible();
  });
test("empty library and collections render the correct states", async ({
  page,
}) => {
  await libraryFixture(page, { empty: true });
  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Một thư viện đang chờ được viết" }),
  ).toBeVisible();
  await page.getByRole("link", { name: /Bộ sưu tập/ }).click();
  await expect(
    page.getByRole("heading", { name: "Chưa có bộ sưu tập" }),
  ).toBeVisible();
});

test("pronunciation on mobile and desktop: list, detail, examples, settings", async ({
  page,
}) => {
  await speechFixture(page);
  await libraryFixture(page);
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/library/category/vocabulary");
    await page.getByRole("button", { name: "Nghe phát âm: 木漏れ日" }).click();
    expect(await speechCalls(page)).toEqual([
      { text: "木漏れ日", lang: "ja-JP", rate: 1, voice: "ja-a" },
    ]);
    await page.getByRole("button", { name: "Dừng phát âm" }).click();
    await page.locator(".knowledge-row").click();
    await page.getByRole("button", { name: "Nghe ví dụ 1" }).click();
    expect((await speechCalls(page)).at(-1)?.text).toBe("木漏れ日が美しい。");
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.goto("/settings");
  await page.getByLabel("Giọng đọc").selectOption("ja-b");
  await page.getByLabel("Tốc độ phát âm").selectOption("0.75");
  await page.getByRole("button", { name: "Nghe thử" }).click();
  expect((await speechCalls(page)).at(-1)).toEqual({
    text: "日本語",
    lang: "ja-JP",
    rate: 0.75,
    voice: "ja-b",
  });
  await page.reload();
  await expect(page.getByLabel("Tốc độ phát âm")).toHaveValue("0.75");
  await page.getByLabel("Ngôn ngữ phát âm").selectOption(enId);
  await page.getByRole("button", { name: "Nghe thử" }).click();
  expect((await speechCalls(page)).at(-1)).toEqual({
    text: "English",
    lang: "en-US",
    rate: 0.75,
    voice: "en-a",
  });
});

test("Mandarin fallback works in list, detail, examples and settings with no Chinese voice listed", async ({
  page,
}) => {
  await speechFixture(page);
  const data = await libraryFixture(page, {
    detail: {
      kind: "vocabulary",
      title: "你好",
      meaning: "Xin chào",
      attributes: {
        reading: "nǐ hǎo",
        examples: [{ text: "你好，朋友。", translation: "Chào bạn." }],
      },
    },
  });
  Object.assign(data.languages[0], {
    language_code: "zh",
    name: "Chinese",
    native_name: "中文",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/library/category/vocabulary");
  await page.getByRole("button", { name: "Nghe phát âm: 你好" }).click();
  expect((await speechCalls(page)).at(-1)).toMatchObject({
    text: "你好",
    lang: "zh-CN",
    rate: 1,
  });
  expect((await speechCalls(page)).at(-1)?.voice).toBeUndefined();
  await page.locator(".knowledge-row").click();
  await page.getByRole("button", { name: "Nghe ví dụ 1" }).click();
  expect((await speechCalls(page)).at(-1)).toMatchObject({
    text: "你好，朋友。",
    lang: "zh-CN",
  });
  await page.goto("/settings");
  await expect(
    page.getByText(/Tengo vẫn có thể thử giọng hệ thống/),
  ).toBeVisible();
  await page.getByRole("button", { name: "Nghe thử" }).click();
  expect((await speechCalls(page)).at(-1)).toMatchObject({
    text: "你好，今天学习中文。",
    lang: "zh-CN",
  });
});
