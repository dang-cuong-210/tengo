import { expect, test } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, enId, uid } from "./fixture";

test("retry session only reviews active failed items, does not alter FSRS, and rejects another workspace", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const setup = await organizationFixture(page);
  const [first, second] = setup.tables.knowledge_items;
  const clone = (title: string, meaning: string, extra: Record<string, unknown> = {}) => ({
    ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
    attributes: { reading: title }, ...extra,
  });
  const learned = clone("Already memorized", "learned", { memorized_at: "2026-12-27T00:00:00Z" });
  const deleted = clone("Deleted item", "deleted", { deleted_at: "2026-12-27T00:00:00Z" });
  setup.tables.knowledge_items.push(clone("花", "hoa"), learned, deleted);
  setup.tables.review_cards = [];
  const session = (language_id: string) => ({
    id: crypto.randomUUID(), user_id: uid, language_id, mode: "manual",
    started_at: "2026-12-27T01:00:00Z", ended_at: "2026-12-27T02:00:00Z",
    answer_count: 5, correct_count: 1, total_response_ms: 5000, accuracy: .2,
  });
  const exam = session(jaId), other = session(enId);
  const sessions = [exam, other];
  const answer = (knowledge_item_id: string, is_correct: boolean) => ({
    id: crypto.randomUUID(), user_id: uid, language_id: jaId, mode: "manual", session_id: exam.id,
    knowledge_item_id, is_correct, answered_at: "2026-12-27T02:00:00Z", response_ms: 1000,
  });
  const answers = [answer(first.id, true), answer(second.id, false), answer(second.id, false),
    answer(learned.id, false), answer(deleted.id, false)];
  const base = "http://127.0.0.1:54321";
  const commands: string[] = [], submissions: Record<string, unknown>[] = [];
  let reviews = 0;
  await page.route(base + "/rest/v1/practice_sessions**", route => {
    const url = new URL(route.request().url());
    const rows = sessions.filter(row => url.searchParams.get("user_id") === "eq." + row.user_id &&
      url.searchParams.get("language_id") === "eq." + row.language_id &&
      url.searchParams.get("mode") === "eq.manual" && url.searchParams.get("ended_at") === "not.is.null" &&
      (!url.searchParams.has("id") || url.searchParams.get("id") === "eq." + row.id));
    return route.fulfill({ json: rows, headers: { "Content-Range": rows.length ? "0-0/" + rows.length : "*/0", "Access-Control-Expose-Headers": "Content-Range" } });
  });
  await page.route(base + "/rest/v1/practice_answers**", route => {
    const url = new URL(route.request().url());
    const rows = answers.filter(row => url.searchParams.get("user_id") === "eq." + row.user_id &&
      url.searchParams.get("language_id") === "eq." + row.language_id &&
      url.searchParams.get("mode") === "eq.manual" && url.searchParams.get("session_id") === "eq." + row.session_id);
    const offset = Number(url.searchParams.get("offset") ?? 0);
    return route.fulfill({ json: rows.slice(offset, offset + 1), headers: { "Content-Range": rows.length ? offset + "-" + offset + "/" + rows.length : "*/0", "Access-Control-Expose-Headers": "Content-Range" } });
  });
  await page.route(base + "/rest/v1/rpc/practice_command", route => {
    const { p_command: cmd, p_payload: payload, p_language_id: language } = route.request().postDataJSON();
    expect(language).toBe(jaId);
    commands.push(cmd);
    if (cmd === "manual_answer") submissions.push(payload);
    return route.fulfill({ json: cmd === "finish" ? { answer_count: 1, correct_count: 1, accuracy: 1, total_response_ms: 1000 } : { id: payload.session_id } });
  });
  await page.route(base + "/functions/v1/practice-review", route => {
    reviews++;
    return route.fulfill({ status: 500, json: { error: "not expected" } });
  });
  await page.goto("/practice/history?language=" + jaId);
  await expect(page.locator(".history-session")).toHaveCount(1);
  await page.locator(".history-disclosure").click();
  const link = page.getByRole("link", { name: "Ôn lại 1 mục sai" });
  await expect(link).toBeVisible();
  await expect(page.getByText("2 mục sai đã nhớ hoặc không còn trong thư viện, không đưa vào ôn.")).toBeVisible();
  await link.click();
  const banner = page.getByRole("region", { name: "Ôn lại câu sai" });
  await expect(banner.getByText("1 mục có thể đưa vào ôn; bỏ qua 2 mục không còn phù hợp.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Flashcard", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Trắc nghiệm", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "Bắt đầu · 1 câu" })).toBeEnabled();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await expect(page.locator(".practice-face strong")).toHaveText("中文 學");
  await page.getByRole("button", { name: /tiếng Trung/ }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await expect(page.getByText(/Lịch FSRS không thay đổi/)).toBeVisible();
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ knowledge_item_id: second.id, is_correct: true });
  expect(commands).toEqual(["start", "manual_answer", "finish"]);
  expect(reviews).toBe(0);

  await page.goto("/practice?language=" + jaId + "&retrySession=" + other.id + "&mode=manual");
  await expect(page.getByText("Không thể tải câu sai từ phiên này.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Bỏ lọc phiên cũ" }).click();
  await expect(page.getByRole("button", { name: "Bắt đầu · 4 câu" })).toBeEnabled();
  expect(page.url()).not.toContain("retrySession");
  expect(commands).toEqual(["start", "manual_answer", "finish"]);
});
