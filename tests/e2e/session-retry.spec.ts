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
  const session = (language_id: string, id: string = crypto.randomUUID()) => ({
    id, user_id: uid, language_id, mode: "manual",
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
    if (cmd === "finish") {
      const completed = submissions.filter(entry => entry.session_id === payload.session_id);
      const correct = completed.filter(entry => entry.is_correct === true).length;
      const row = {
        ...session(jaId, String(payload.session_id)), answer_count: completed.length,
        correct_count: correct, accuracy: completed.length ? correct / completed.length : 0,
      };
      sessions.push(row);
      answers.push(...completed.map(entry => ({
        ...answer(String(entry.knowledge_item_id), entry.is_correct === true), session_id: row.id,
      })));
      return route.fulfill({ json: row });
    }
    return route.fulfill({ json: { id: payload.session_id } });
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
  await expect(page.getByRole("region", { name: "Hôm nay" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Sổ từ khó/ })).toHaveCount(0);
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
  await expect(page.getByRole("button", { name: "Ôn lại câu sai", exact: true })).toHaveCount(0);
  expect(submissions).toHaveLength(1);
  expect(submissions[0]).toMatchObject({ knowledge_item_id: second.id, is_correct: true });
  expect(commands).toEqual(["start", "manual_answer", "finish"]);
  expect(reviews).toBe(0);

  await page.goto("/practice?language=" + jaId + "&retrySession=" + other.id + "&mode=manual");
  await expect(page.getByText("Không thể tải câu sai từ phiên này.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Bỏ lọc phiên cũ" }).click();
  await expect(page.getByRole("region", { name: "Hôm nay" })).toBeVisible();
  await expect(page.getByRole("link", { name: /Sổ từ khó/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu · 4 câu" })).toBeEnabled();
  expect(page.url()).not.toContain("retrySession");
  expect(commands).toEqual(["start", "manual_answer", "finish"]);

  // A new exam can retry its own wrong answers directly from the summary.
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Số câu" }).fill("1");
  await page.getByRole("button", { name: "Bắt đầu kiểm tra · 1 câu" }).click();
  const prompt = page.locator(".practice-face strong");
  await expect(prompt).toBeVisible();
  const title = await prompt.innerText();
  const item = setup.tables.knowledge_items.find(row => row.title === title);
  expect(item).toBeDefined();
  await page.locator(".practice-pair button").filter({ hasNotText: String(item!.meaning) }).first().click();
  await expect(page.getByText("Đã lưu câu trả lời.")).toBeVisible();
  await page.getByRole("button", { name: "Nộp bài" }).click();
  await expect(page.getByText("Điểm toàn đề: 0/1 · 0%")).toBeVisible();
  expect(submissions[1]).toMatchObject({ knowledge_item_id: item!.id, is_correct: false });
  await page.getByRole("button", { name: "Ôn lại câu sai", exact: true }).click();
  await expect(page.getByRole("region", { name: "Ôn lại câu sai" }).getByText("1 mục có thể đưa vào ôn.")).toBeVisible();
  expect(new URL(page.url()).searchParams.get("retrySession")).toBe(submissions[1].session_id);
  await expect(page.getByRole("button", { name: "Bắt đầu · 1 câu" })).toBeEnabled();
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await expect(page.locator(".practice-face strong")).toHaveText(title);
  expect(reviews).toBe(0);
});
