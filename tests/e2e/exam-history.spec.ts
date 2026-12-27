import { expect, test } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { enId, jaId, uid } from "./fixture";

test("exam history uses synchronized manual sessions, scores and scoped details", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const setup = await organizationFixture(page);
  const [first, second, third, english] = setup.tables.knowledge_items;
  third.deleted_at = "2026-12-27T00:00:00Z";
  const session = (day: number, answer_count: number, correct_count: number, extra: Record<string, unknown> = {}) => ({
    id: crypto.randomUUID(), user_id: uid, language_id: jaId, mode: "manual",
    started_at: new Date(Date.UTC(2026, 11, day, 1)).toISOString(),
    ended_at: new Date(Date.UTC(2026, 11, day, 2)).toISOString(),
    answer_count, correct_count, total_response_ms: 5000, accuracy: answer_count ? correct_count / answer_count : null, ...extra,
  });
  const exam = session(27, 2, 1);
  const quiz = session(26, 3, 2);
  const zero = session(25, 0, 0);
  const other = session(27, 1, 1, { language_id: enId });
  const sessions = [exam, quiz, zero, other, session(28, 9, 9, { mode: "fsrs" }),
    session(28, 5, 5, { ended_at: null }), session(28, 8, 8, { user_id: crypto.randomUUID() })];
  const answer = (knowledge_item_id: string, is_correct: boolean, session_id: string, extra: Record<string, unknown> = {}) => ({
    id: crypto.randomUUID(), user_id: uid, language_id: jaId, mode: "manual", session_id, knowledge_item_id,
    is_correct, response_ms: 2500, answered_at: "2026-12-27T02:00:00Z", ...extra,
  });
  const answers = [
    answer(first.id, true, exam.id),
    answer(third.id, false, exam.id),
    answer(second.id, false, quiz.id),
    answer(english.id, false, exam.id, { language_id: enId }),
    answer(second.id, false, exam.id, { user_id: crypto.randomUUID() }),
  ];
  await page.addInitScript(({ key, id }) => {
    localStorage.setItem(key, JSON.stringify([{ id, total: 4 }]));
  }, { key: "tengo.exam.history.v1:" + uid + ":" + jaId, id: exam.id });
  const requests: { url: URL; method: string }[] = [];
  await page.route("http://127.0.0.1:54321/rest/v1/practice_sessions**", async route => {
    const request = route.request(), url = new URL(request.url());
    requests.push({ url, method: request.method() });
    const rows = sessions.filter(row => url.searchParams.get("user_id") === "eq." + row.user_id &&
      url.searchParams.get("language_id") === "eq." + row.language_id &&
      url.searchParams.get("mode") === "eq." + row.mode &&
      url.searchParams.get("ended_at") === "not.is.null" && !!row.ended_at)
      .sort((a,b) => String(b.ended_at).localeCompare(String(a.ended_at)) || a.id.localeCompare(b.id));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    return route.fulfill({ status: 200, json: rows.slice(offset, offset + 1), headers: {
      "Content-Range": rows.length ? offset + "-" + offset + "/" + rows.length : "*/0",
      "Access-Control-Expose-Headers": "Content-Range",
    }});
  });
  await page.route("http://127.0.0.1:54321/rest/v1/practice_answers**", async route => {
    const request = route.request(), url = new URL(request.url());
    requests.push({ url, method: request.method() });
    const rows = answers.filter(row => url.searchParams.get("user_id") === "eq." + row.user_id &&
      url.searchParams.get("language_id") === "eq." + row.language_id &&
      url.searchParams.get("mode") === "eq." + row.mode &&
      url.searchParams.get("session_id") === "eq." + row.session_id).sort((a,b) => a.id.localeCompare(b.id));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    return route.fulfill({ status: 200, json: rows.slice(offset, offset + 1), headers: {
      "Content-Range": rows.length ? offset + "-" + offset + "/" + rows.length : "*/0",
      "Access-Control-Expose-Headers": "Content-Range",
    }});
  });
  await page.goto("/practice/history?language=" + jaId);
  await expect(page.getByRole("heading", { name: "Lịch sử kiểm tra" })).toBeVisible();
  const rows = page.locator(".history-session");
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("25%");
  await expect(rows.first()).toContainText("Bỏ trống 2 câu");
  await expect(rows.nth(1)).toContainText("67%");
  await expect(page.getByRole("heading", { name: "Tỷ lệ đúng trên câu đã trả lời" })).toBeVisible();
  await page.getByRole("button", { name: "Đề kiểm tra", exact: true }).click();
  await expect(rows).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Điểm toàn đề" })).toBeVisible();
  await rows.first().getByRole("button").click();
  await expect(rows.first().getByText("漢字 日本")).toBeVisible();
  await expect(rows.first().getByText("Mục không còn trong thư viện")).toBeVisible();
  await rows.first().getByLabel("Chỉ câu sai").check();
  await expect(rows.first().getByText("漢字 日本")).toHaveCount(0);
  await expect(rows.first().getByText("Mục không còn trong thư viện")).toBeVisible();
  expect(requests.every(({url,method}) => method === "GET" &&
    url.searchParams.get("user_id") === "eq." + uid &&
    url.searchParams.get("language_id") === "eq." + jaId &&
    url.searchParams.get("mode") === "eq.manual")).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.getByLabel("Ngôn ngữ lịch sử kiểm tra").selectOption(enId);
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("100%");
  await page.getByRole("button", { name: "Đề kiểm tra", exact: true }).click();
  await expect(page.getByText("Chưa có đề kiểm tra trên thiết bị này")).toBeVisible();
  expect(requests.every(({ method }) => method === "GET")).toBe(true);
});
