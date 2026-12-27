import { expect, test } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { uid, jaId, enId } from "./fixture";

test("difficult notebook is scoped, paginated and opens a filtered quiz without mutating FSRS", async ({ page }) => {
  const setup = await organizationFixture(page);
  const [first, second, third, english] = setup.tables.knowledge_items;
  const clone = (title: string, meaning: string, extra: Record<string, unknown> = {}) => ({
    ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
    attributes: { reading: title }, ...extra,
  });
  const learned = clone("Already memorized", "learned", { memorized_at: new Date().toISOString() });
  const deleted = clone("Deleted item", "deleted", { deleted_at: new Date().toISOString() });
  setup.tables.knowledge_items.push(clone("花", "hoa"), learned, deleted);
  setup.tables.review_cards = [];
  const failure = (item: string, days: number, mode = "manual", language_id = jaId, user_id = uid, is_correct = false) => ({
    id: crypto.randomUUID(), knowledge_item_id: item, mode, language_id, user_id, is_correct,
    answered_at: new Date(Date.now() - days * 86_400_000).toISOString(),
  });
  const answers = [
    failure(first.id, 1, "fsrs"), failure(first.id, 2),
    failure(second.id, 3), failure(third.id, 31), failure(third.id, 1, "fsrs", jaId, uid, true),
    failure(learned.id, 1), failure(deleted.id, 1),
    failure(english.id, 1, "manual", enId),
    failure(third.id, 1, "manual", jaId, "44444444-4444-4444-8444-444444444444"),
  ];
  const requests: { url: URL; method: string }[] = [];
  await page.route("http://127.0.0.1:54321/rest/v1/practice_answers**", async route => {
    const request = route.request(), url = new URL(request.url());
    requests.push({ url, method: request.method() });
    const dateBounds = url.searchParams.getAll("answered_at");
    const start = Date.parse(dateBounds.find(value => value.startsWith("gte."))?.slice(4) ?? "");
    const end = Date.parse(dateBounds.find(value => value.startsWith("lte."))?.slice(4) ?? "");
    const rows = answers.filter(row =>
      url.searchParams.get("user_id") === "eq." + row.user_id &&
      url.searchParams.get("language_id") === "eq." + row.language_id &&
      url.searchParams.get("is_correct") === "eq." + row.is_correct &&
      Date.parse(row.answered_at) >= start && Date.parse(row.answered_at) <= end
    ).sort((a,b) => b.answered_at.localeCompare(a.answered_at) || a.id.localeCompare(b.id));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    // Simulate a project with a lower PostgREST page cap.
    return route.fulfill({ status: 200, json: rows.slice(offset, offset + 1), headers: {
      "Content-Range": rows.length ? offset + "-" + offset + "/" + rows.length : "*/0",
      "Access-Control-Expose-Headers": "Content-Range",
    }});
  });
  await page.goto("/practice/difficult?language=" + jaId);
  await expect(page.getByRole("heading", { name: "Sổ từ khó" })).toBeVisible();
  const rows = page.locator(".difficult-row");
  await expect(rows).toHaveCount(2);
  await expect(rows.first().getByRole("heading", { name: "漢字 日本" })).toBeVisible();
  await expect(rows.first().getByText("FSRS 1 · Trắc nghiệm 1")).toBeVisible();
  await expect(rows.nth(1).getByRole("heading", { name: "中文 學" })).toBeVisible();
  expect(requests.length).toBeGreaterThanOrEqual(5);
  expect(requests.every(({ url, method }) => method === "GET" &&
    url.searchParams.get("user_id") === "eq." + uid &&
    url.searchParams.get("language_id") === "eq." + jaId &&
    url.searchParams.get("is_correct") === "eq.false")).toBe(true);
  const metadata = setup.requests.filter(({url}) => url.pathname.endsWith("/knowledge_items"));
  expect(metadata.length).toBeGreaterThan(0);
  expect(metadata.every(({url,method}) => method === "GET" &&
    url.searchParams.get("user_id") === "eq." + uid &&
    url.searchParams.get("language_id") === "eq." + jaId)).toBe(true);
  await page.getByLabel("Ngôn ngữ sổ từ khó").selectOption(enId);
  await expect(rows).toHaveCount(1);
  await expect(rows.first().getByRole("heading", { name: "Private workspace" })).toBeVisible();
  await page.getByLabel("Ngôn ngữ sổ từ khó").selectOption(jaId);
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Sai từ 2 lần", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await page.getByRole("link", { name: "Ôn sổ từ khó" }).click();
  await expect(page.getByLabel("Sổ từ khó", { exact: true })).toHaveValue("2");
  await expect(page.getByRole("button", { name: "Trắc nghiệm" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Bắt đầu · 1 câu" })).toBeEnabled();
  expect(setup.requests.filter(({method}) => method !== "GET" && method !== "HEAD")).toHaveLength(0);
  expect(requests.every(({method}) => method === "GET")).toBe(true);
});
