import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, enId } from "./fixture";

test("selected library items stay scoped, survive reload, and are revalidated before practice", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second, changed] = state.tables.knowledge_items;
  for (const [title, meaning] of [["花", "hoa"], ["山", "núi"]]) {
    state.tables.knowledge_items.push({
      ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
      attributes: { reading: title },
    });
  }
  state.tables.review_cards = [];
  const commands: string[] = [], answers: Record<string, unknown>[] = [];
  let fsrs = 0;
  await page.route("**/rest/v1/rpc/practice_command", route => {
    const { p_language_id, p_command, p_payload } = route.request().postDataJSON();
    expect(p_language_id).toBe(jaId);
    commands.push(p_command);
    if (p_command === "start") expect(p_payload.mode).toBe("manual");
    if (p_command === "manual_answer") answers.push(p_payload);
    return route.fulfill({ json: p_command === "finish" ? {
      answer_count: answers.length,
      correct_count: answers.filter(answer => answer.is_correct).length,
      accuracy: answers.filter(answer => answer.is_correct).length / answers.length,
      total_response_ms: 1000,
    } : { id: p_payload.session_id } });
  });
  await page.route("**/functions/v1/practice-review", route => {
    fsrs++;
    return route.fulfill({ status: 500, json: { error: "unexpected FSRS call" } });
  });
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  const open = page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true });
  await expect(open).toBeDisabled();
  for (const item of [first, second, changed]) {
    await page.getByRole("checkbox", { name: "Chọn: " + item.title, exact: true }).check();
  }
  await expect(open).toBeEnabled();
  await open.click();
  const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
  await expect(group.getByText("3 mục đã chọn", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu · 3 câu" })).toBeEnabled();
  await expect(page.getByRole("combobox", { name: "Ngôn ngữ luyện tập" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Flashcard", exact: true })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Trắc nghiệm", exact: true })).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(page.url()).not.toContain(first.id);
  expect(commands).toEqual([]);

  await page.reload();
  await expect(group.getByText("3 mục đã chọn", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu · 3 câu" })).toBeEnabled();
  // A different tab marks a selected item as memorized before the user starts.
  changed.memorized_at = "2026-12-28T00:00:00Z";
  await page.getByRole("button", { name: "Bắt đầu · 3 câu" }).click();
  await expect(page.getByText("Nhóm đã thay đổi hoặc chưa tải được.", { exact: false })).toBeVisible();
  expect(commands).toEqual([]);
  await page.getByRole("button", { name: "Tải lại nhóm" }).click();
  await expect(group.getByText("Bỏ qua 1 mục đã nhớ hoặc không còn khả dụng.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu · 2 câu" })).toBeEnabled();
  await page.getByRole("button", { name: "Bắt đầu · 2 câu" }).click();
  for (let index = 0; index < 2; index++) {
    await expect(page.getByText("Câu " + (index + 1) + " / 2", { exact: true })).toBeVisible();
    const title = await page.locator(".practice-face strong").innerText();
    expect([first.title, second.title]).toContain(title);
    await page.locator(".practice-pair button").first().click();
    await page.getByRole("button", { name: index === 0 ? "Câu tiếp theo" : "Xem tổng kết", exact: true }).click();
  }
  await expect(page.getByText(/Lịch FSRS không thay đổi/)).toBeVisible();
  expect(answers.map(answer => answer.knowledge_item_id).sort()).toEqual([first.id, second.id].sort());
  expect(commands).toEqual(["start", "manual_answer", "manual_answer", "finish"]);
  expect(fsrs).toBe(0);
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group).toBeVisible();
  await expect(group.getByText("Đã luyện 2/3 mục", { exact: true })).toBeVisible();
  await expect(group.getByText("Hoàn thành các mục đang học trong nhóm.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu", exact: true })).toBeDisabled();
  page.once("dialog", dialog => dialog.accept());
  await group.getByRole("button", { name: "Luyện lại cả nhóm" }).click();
  await expect(group.getByText("Đã luyện 0/3 mục", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Bắt đầu · 2 câu" })).toBeEnabled();
  await page.getByRole("button", { name: "Bỏ chọn nhóm" }).click();
  await expect(group).toHaveCount(0);
  await expect(page.getByRole("region", { name: "Hôm nay" })).toBeVisible();
  await expect(page.getByRole("combobox", { name: "Ngôn ngữ luyện tập" })).toBeEnabled();
});

test("missing and cross-workspace library selection never silently starts general practice", async ({ page }) => {
  await organizationFixture(page);
  await page.goto("/practice?language=" + jaId + "&selection=1&mode=manual");
  await expect(page.getByRole("heading", { name: "Không tìm thấy nhóm đã chọn" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Bắt đầu/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Về Thư viện", exact: true }).click();
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  await page.getByRole("checkbox", { name: "Chọn: English", exact: true }).check();
  await page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true }).click();
  await expect(page.getByRole("region", { name: "Luyện nhóm đã chọn" })).toBeVisible();
  // Keep the real browser history state but change the URL to another workspace.
  await page.evaluate(id => {
    history.replaceState(history.state, "", "/practice?language=" + id + "&selection=1&mode=manual");
  }, enId);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Không tìm thấy nhóm đã chọn" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^Bắt đầu/ })).toHaveCount(0);
  await page.getByRole("button", { name: "Bỏ chọn nhóm" }).click();
  await expect(page.getByRole("region", { name: "Hôm nay" })).toBeVisible();
  expect(page.url()).not.toContain("selection=");
});


test("large groups split at 50, persist confirmed progress across reload and do not repeat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await organizationFixture(page);
  for (let index = 0; index < 50; index++) {
    const title = "Group item " + index;
    state.tables.knowledge_items.push({
      ...state.first, id: crypto.randomUUID(), title, normalized_title: title,
      meaning: "Meaning " + index, attributes: { reading: title },
    });
  }
  state.tables.review_cards = [];
  const accepted: Record<string, unknown>[] = [], attempts: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/practice_command", route => {
    const { p_language_id, p_command, p_payload } = route.request().postDataJSON();
    expect(p_language_id).toBe(jaId);
    if (p_command === "manual_answer") {
      attempts.push(p_payload);
      if (attempts.length === 1) return route.fulfill({ status: 503, json: { error: "try again" } });
      accepted.push(p_payload);
    }
    const answers = accepted.filter(answer => answer.session_id === p_payload.session_id);
    const correct = answers.filter(answer => answer.is_correct).length;
    return route.fulfill({ json: p_command === "finish" ? {
      answer_count: answers.length, correct_count: correct,
      accuracy: answers.length ? correct / answers.length : 0, total_response_ms: 100,
    } : { id: p_payload.session_id } });
  });
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  await page.getByRole("button", { name: "Chọn tất cả kết quả" }).click();
  await expect(page.getByText("Đã chọn 53 mục")).toBeVisible();
  await page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true }).click();
  const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
  await expect(group.getByText("Đã luyện 0/53 mục")).toBeVisible();
  const start = page.getByRole("button", { name: "Bắt đầu · 50 câu" });
  await expect(start).toBeEnabled();
  await start.click();
  await expect(page.getByText("Câu 1 / 50", { exact: true })).toBeVisible();
  await page.locator(".practice-pair button").first().click();
  await expect(page.getByRole("button", { name: "Thử lưu lại" })).toBeVisible();
  expect(accepted).toHaveLength(0);
  // A failed, pending answer is not counted as completed.
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith("tengo.library-group.v1:")).length)).toBe(0);
  await page.goto("/practice");
  const savedGroups = page.getByRole("region", { name: "Nhóm đang luyện" });
  await expect(savedGroups.getByText("Nhóm 53 mục")).toBeVisible();
  await expect(savedGroups.getByText("Đã luyện 0/53 mục")).toBeVisible();
  await page.getByRole("button", { name: "Tiếp tục phiên" }).click();
  await page.getByRole("button", { name: "Thử lưu lại" }).click();
  await expect(page.getByRole("button", { name: "Câu tiếp theo" })).toBeEnabled();
  expect(accepted).toHaveLength(1);
  expect(attempts[1]).toEqual(attempts[0]);
  page.once("dialog", dialog => dialog.accept());
  await page.getByRole("button", { name: "Kết thúc sớm" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group.getByText("Đã luyện 1/53 mục")).toBeVisible();
  await expect(group.getByText("52 câu còn có thể luyện trong nhóm.")).toBeVisible();
  await page.goto("/practice");
  await expect(savedGroups.getByText("Đã luyện 1/53 mục")).toBeVisible();
  await savedGroups.getByRole("link", { name: "Tiếp tục nhóm", exact: true }).click();
  await expect(group.getByText("Đã luyện 1/53 mục")).toBeVisible();
  const groupUrl = page.url();
  // A reopened PWA may retain the URL but not React Router history state.
  await page.evaluate(() => history.replaceState(null, "", location.href));
  await page.reload();
  await expect(group.getByText("Đã luyện 1/53 mục")).toBeVisible();
  await expect(start).toBeEnabled();
  await page.getByRole("spinbutton", { name: "Số câu" }).fill("1");
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await expect(page.locator(".practice-face strong")).toBeVisible();
  await page.locator(".practice-pair button").first().click();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group.getByText("Đã luyện 2/53 mục")).toBeVisible();
  expect(accepted).toHaveLength(2);
  expect(accepted[1].knowledge_item_id).not.toBe(accepted[0].knowledge_item_id);
  await page.goto("/practice");
  await expect(savedGroups.getByText("Đã luyện 2/53 mục")).toBeVisible();
  const language = page.getByRole("combobox", { name: "Ngôn ngữ luyện tập" });
  await language.selectOption(enId);
  await expect(savedGroups.getByText("Nhóm 53 mục")).toHaveCount(0);
  await language.selectOption(jaId);
  await expect(savedGroups.getByText("Nhóm 53 mục")).toBeVisible();
  page.once("dialog", dialog => dialog.accept());
  await savedGroups.getByRole("button", { name: "Bỏ lưu", exact: true }).click();
  await expect(savedGroups.getByText("Nhóm 53 mục")).toHaveCount(0);
  expect(accepted).toHaveLength(2);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto(groupUrl);
  await expect(page.getByRole("heading", { name: "Không tìm thấy nhóm đã chọn" })).toBeVisible();
});
