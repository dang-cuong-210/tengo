import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { organizationFixture } from "./organizationFixture";
import { jaId, enId, uid } from "./fixture";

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

test("saved groups can be named, categorized, searched and filtered without losing progress", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second] = state.tables.knowledge_items;
  for (const [title, meaning] of [["花", "hoa"], ["山", "núi"]]) {
    state.tables.knowledge_items.push({
      ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
      attributes: { reading: title },
    });
  }
  state.tables.review_cards = [];
  const answers: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/practice_command", route => {
    const { p_language_id, p_command, p_payload } = route.request().postDataJSON();
    expect(p_language_id).toBe(jaId);
    if (p_command === "manual_answer") answers.push(p_payload);
    const current = answers.filter(answer => answer.session_id === p_payload.session_id);
    const correct = current.filter(answer => answer.is_correct).length;
    return route.fulfill({ json: p_command === "finish" ? {
      answer_count: current.length, correct_count: correct,
      accuracy: current.length ? correct / current.length : 0, total_response_ms: 100,
    } : { id: p_payload.session_id } });
  });
  const createNamedGroup = async (title: string, name: string, category: string) => {
    await page.goto("/library/category/all");
    await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
    await page.getByRole("checkbox", { name: "Chọn: " + title, exact: true }).check();
    await page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true }).click();
    const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
    await group.getByRole("button", { name: "Đặt tên nhóm" }).click();
    await group.getByRole("textbox", { name: "Tên nhóm" }).fill(name);
    await group.getByRole("textbox", { name: "Nhãn phân loại" }).fill(category);
    await group.getByRole("button", { name: "Lưu tên và nhãn" }).click();
    await expect(group.getByText(name, { exact: true })).toBeVisible();
  };
  await createNamedGroup(String(first.title), "N1 – Từ công việc", "JLPT");
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await page.locator(".practice-pair button").first().click();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(page.getByRole("region", { name: "Luyện nhóm đã chọn" }).getByText("Đã luyện 1/1 mục")).toBeVisible();
  await createNamedGroup(String(second.title), "Ôn cuối tuần", "Cuối tuần");
  await page.goto("/practice");
  const saved = page.getByRole("region", { name: "Nhóm đang luyện" });
  const groupA = saved.locator(".saved-group-row").filter({ hasText: "N1 – Từ công việc" });
  const groupB = saved.locator(".saved-group-row").filter({ hasText: "Ôn cuối tuần" });
  await expect(groupA).toBeVisible();
  await expect(groupB).toBeVisible();
  await expect(groupA.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  const search = saved.getByRole("searchbox", { name: "Tìm nhóm" });
  await search.fill("tu cong viec");
  await expect(groupA).toBeVisible();
  await expect(groupB).toHaveCount(0);
  await search.fill("");
  const status = saved.getByRole("combobox", { name: "Trạng thái nhóm" });
  await status.selectOption("complete");
  await expect(groupA).toBeVisible();
  await expect(groupB).toHaveCount(0);
  await status.selectOption("pending");
  await expect(groupB).toBeVisible();
  await expect(groupA).toHaveCount(0);
  await status.selectOption("all");
  await saved.getByRole("combobox", { name: "Nhãn nhóm" }).selectOption({ label: "Cuối tuần" });
  await expect(groupB).toBeVisible();
  await expect(groupA).toHaveCount(0);
  await saved.getByRole("button", { name: "Bỏ bộ lọc" }).click();
  await groupB.getByRole("button", { name: "Đổi tên nhóm" }).click();
  await groupB.getByRole("textbox", { name: "Tên nhóm" }).fill("Ôn N2");
  await groupB.getByRole("textbox", { name: "Nhãn phân loại" }).fill("JLPT N2");
  await groupB.getByRole("button", { name: "Lưu tên và nhãn" }).click();
  await page.reload();
  await expect(saved.getByText("Ôn N2", { exact: true })).toBeVisible();
  await expect(groupA.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  await saved.getByRole("combobox", { name: "Nhãn nhóm" }).selectOption({ label: "JLPT N2" });
  await expect(saved.getByText("Ôn N2", { exact: true })).toBeVisible();
  await expect(groupA).toHaveCount(0);
  expect(answers).toHaveLength(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("editing a saved group retains completed items, adds new items and never deletes library content", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second, third] = state.tables.knowledge_items;
  for (const [title, meaning] of [["花", "hoa"], ["山", "núi"]]) {
    state.tables.knowledge_items.push({
      ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
      attributes: { reading: title },
    });
  }
  state.tables.review_cards = [];
  const answers: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/practice_command", route => {
    const { p_language_id, p_command, p_payload } = route.request().postDataJSON();
    expect(p_language_id).toBe(jaId);
    if (p_command === "manual_answer") answers.push(p_payload);
    const current = answers.filter(answer => answer.session_id === p_payload.session_id);
    const correct = current.filter(answer => answer.is_correct).length;
    return route.fulfill({ json: p_command === "finish" ? {
      answer_count: current.length, correct_count: correct,
      accuracy: current.length ? correct / current.length : 0, total_response_ms: 100,
    } : { id: p_payload.session_id } });
  });
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  for (const item of [first, second]) await page.getByRole("checkbox", { name: "Chọn: " + item.title, exact: true }).check();
  await page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true }).click();
  const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
  await expect(group.getByText("2 mục đã chọn")).toBeVisible();
  await page.getByRole("spinbutton", { name: "Số câu" }).fill("1");
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await page.locator(".practice-pair button").first().click();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group.getByText("Đã luyện 1/2 mục")).toBeVisible();
  const removed = answers[0].knowledge_item_id === first.id ? second : first;
  const retained = removed.id === first.id ? second : first;
  const url = page.url();
  await group.getByRole("button", { name: "Sửa danh sách nhóm" }).click();
  const editor = page.getByRole("region", { name: "Sửa danh sách nhóm" });
  await editor.getByRole("checkbox", { name: "Chọn mục: " + removed.title, exact: true }).uncheck();
  await expect(editor.getByText("Sẽ bỏ khỏi nhóm")).toBeVisible();
  await editor.getByRole("button", { name: "Hủy" }).click();
  await expect(group.getByText("2 mục đã chọn")).toBeVisible();
  await group.getByRole("button", { name: "Sửa danh sách nhóm" }).click();
  await editor.getByRole("checkbox", { name: "Chọn mục: " + removed.title, exact: true }).uncheck();
  await editor.getByRole("button", { name: "Tất cả mục", exact: true }).click();
  const search = editor.getByRole("searchbox", { name: "Tìm kiến thức" });
  await search.fill(String(third.title));
  await editor.getByRole("checkbox", { name: "Chọn mục: " + third.title, exact: true }).check();
  await search.fill("");
  await expect(editor.getByRole("checkbox", { name: "Chọn mục: Private workspace", exact: true })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await editor.getByRole("button", { name: "Lưu danh sách" }).click();
  await expect(group.getByText("Đã luyện 1/2 mục")).toBeVisible();
  await expect(group.getByText("1 câu còn có thể luyện trong nhóm.")).toBeVisible();
  expect(page.url()).toBe(url);
  await page.reload();
  await expect(group.getByText("Đã luyện 1/2 mục")).toBeVisible();
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await expect(page.locator(".practice-face strong")).toHaveText(String(third.title));
  await page.locator(".practice-pair button").first().click();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group.getByText("Đã luyện 2/2 mục")).toBeVisible();
  expect(answers.map(answer => answer.knowledge_item_id)).toEqual([retained.id, third.id]);
  expect(state.tables.knowledge_items.find(item => item.id === removed.id)?.deleted_at).toBeNull();
});

test("library bulk selection appends to an existing group, skips duplicates and preserves progress", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second, third] = state.tables.knowledge_items;
  for (const [title, meaning] of [["花", "hoa"], ["山", "núi"]]) {
    state.tables.knowledge_items.push({
      ...first, id: crypto.randomUUID(), title, meaning, normalized_title: title,
      attributes: { reading: title },
    });
  }
  state.tables.review_cards = [];
  const answers: Record<string, unknown>[] = [];
  await page.route("**/rest/v1/rpc/practice_command", route => {
    const { p_language_id, p_command, p_payload } = route.request().postDataJSON();
    expect(p_language_id).toBe(jaId);
    if (p_command === "manual_answer") answers.push(p_payload);
    const current = answers.filter(answer => answer.session_id === p_payload.session_id);
    const correct = current.filter(answer => answer.is_correct).length;
    return route.fulfill({ json: p_command === "finish" ? {
      answer_count: current.length, correct_count: correct,
      accuracy: current.length ? correct / current.length : 0, total_response_ms: 100,
    } : { id: p_payload.session_id } });
  });
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  await page.getByRole("checkbox", { name: "Chọn: " + first.title, exact: true }).check();
  await page.getByRole("button", { name: "Luyện nhóm đã chọn", exact: true }).click();
  const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
  await group.getByRole("button", { name: "Đặt tên nhóm" }).click();
  await group.getByRole("textbox", { name: "Tên nhóm" }).fill("Ôn tập N1");
  await group.getByRole("button", { name: "Lưu tên và nhãn" }).click();
  const url = page.url();
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await page.locator(".practice-pair button").first().click();
  await page.getByRole("button", { name: "Xem tổng kết" }).click();
  await page.getByRole("button", { name: "Tiếp tục nhóm" }).click();
  await expect(group.getByText("Đã luyện 1/1 mục")).toBeVisible();
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  for (const item of [first, second, third]) await page.getByRole("checkbox", { name: "Chọn: " + item.title, exact: true }).check();
  await page.getByRole("button", { name: "Thêm vào nhóm đã lưu", exact: true }).click();
  const picker = page.getByRole("region", { name: "Thêm vào nhóm đã lưu" });
  await expect(picker.getByText("Thêm 2 mục · 1 mục đã có · Tổng 3/1000")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await picker.getByRole("button", { name: "Xác nhận thêm" }).click();
  await expect(page.getByText("Đã thêm 2 mục vào Ôn tập N1. Bỏ qua 1 mục đã có.", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Thêm vào nhóm đã lưu", exact: true }).click();
  await expect(picker.getByText("Thêm 0 mục · 3 mục đã có · Tổng 3/1000")).toBeVisible();
  await picker.getByRole("button", { name: "Xác nhận thêm" }).click();
  await expect(page.getByText("Tất cả mục đã có trong nhóm; không tạo bản trùng.", { exact: false })).toBeVisible();
  await page.getByRole("link", { name: "Mở nhóm", exact: true }).click();
  await expect(group.getByText("Đã luyện 1/3 mục")).toBeVisible();
  await expect(group.getByText("Ôn tập N1", { exact: true })).toBeVisible();
  expect(page.url()).toBe(url);
  await page.reload();
  await expect(group.getByText("Đã luyện 1/3 mục")).toBeVisible();
  expect(answers.map(answer => answer.knowledge_item_id)).toEqual([first.id]);
});

test("pinned groups stay first across reload, filters and the bulk-add picker", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second] = state.tables.knowledge_items;
  const groupA = { selection: { userId: uid, workspaceId: jaId, groupId: crypto.randomUUID(), ids: [first.id] }, name: "Nhóm N1", createdAt: 1000 };
  const groupB = { selection: { userId: uid, workspaceId: jaId, groupId: crypto.randomUUID(), ids: [second.id] }, name: "Nhóm N2", createdAt: 2000 };
  await page.goto("/practice");
  await page.evaluate(({ a, b }) => {
    localStorage.setItem("tengo.saved-groups.v1:" + a.selection.userId + ":" + a.selection.workspaceId, JSON.stringify([b, a]));
    const { userId, workspaceId, groupId, ids } = a.selection;
    localStorage.setItem("tengo.library-group.v1:" + userId + ":" + workspaceId + ":" + groupId,
      JSON.stringify({ userId, workspaceId, groupId, completed: ids }));
  }, { a: groupA, b: groupB });
  await page.reload();
  const saved = page.getByRole("region", { name: "Nhóm đang luyện" });
  const rows = saved.locator(".saved-group-row");
  const a = rows.filter({ hasText: "Nhóm N1" });
  const b = rows.filter({ hasText: "Nhóm N2" });
  await expect(rows.first()).toContainText("Nhóm N2");
  await expect(a.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  await a.getByRole("button", { name: "Ghim nhóm", exact: true }).click();
  await expect(rows.first()).toContainText("Nhóm N1");
  await expect(a.getByRole("button", { name: "Bỏ ghim nhóm", exact: true })).toHaveAttribute("aria-pressed", "true");
  await saved.getByRole("button", { name: "Chỉ nhóm đã ghim" }).click();
  await expect(a).toBeVisible();
  await expect(b).toHaveCount(0);
  await saved.getByRole("button", { name: "Bỏ bộ lọc" }).click();
  await expect(b).toBeVisible();
  await page.reload();
  await expect(rows.first()).toContainText("Nhóm N1");
  await expect(a.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/library/category/all");
  await page.getByRole("button", { name: "Chọn nhiều", exact: true }).click();
  await page.getByRole("checkbox", { name: "Chọn: " + second.title, exact: true }).check();
  await page.getByRole("button", { name: "Thêm vào nhóm đã lưu", exact: true }).click();
  const options = page.getByRole("combobox", { name: "Nhóm luyện tập" }).locator("option");
  await expect(options.nth(1)).toHaveText("Đã ghim · Nhóm N1 (1)");
  await expect(options.nth(2)).toHaveText("Nhóm N2 (1)");
  await page.goto("/practice");
  await a.getByRole("button", { name: "Bỏ ghim nhóm", exact: true }).click();
  await expect(rows.first()).toContainText("Nhóm N2");
  await page.reload();
  await expect(rows.first()).toContainText("Nhóm N2");
  await expect(a.getByText("Đã luyện hết", { exact: true })).toBeVisible();
});

test("group backups restore missing groups, pin state and progress without replacing existing groups", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await organizationFixture(page);
  const [first, second] = state.tables.knowledge_items;
  const groupA = { selection: { userId: uid, workspaceId: jaId, groupId: crypto.randomUUID(), ids: [first.id] },
    name: "Nhóm cần sao lưu", category: "N1", pinnedAt: 1000, createdAt: 1000 };
  const groupB = { selection: { userId: uid, workspaceId: jaId, groupId: crypto.randomUUID(), ids: [second.id] },
    name: "Nhóm cũ", createdAt: 2000 };
  await page.goto("/practice");
  await page.evaluate(({ a, b }) => {
    localStorage.setItem("tengo.saved-groups.v1:" + a.selection.userId + ":" + a.selection.workspaceId, JSON.stringify([a,b]));
    const { userId, workspaceId, groupId, ids } = a.selection;
    localStorage.setItem("tengo.library-group.v1:" + userId + ":" + workspaceId + ":" + groupId,
      JSON.stringify({ userId, workspaceId, groupId, completed: ids }));
  }, { a: groupA, b: groupB });
  await page.reload();
  const saved = page.getByRole("region", { name: "Nhóm đang luyện" });
  const open = saved.getByRole("button", { name: "Sao lưu và khôi phục nhóm", exact: true });
  await open.click();
  const panel = saved.getByRole("region", { name: "Sao lưu và khôi phục nhóm" });
  const download = page.waitForEvent("download");
  await panel.getByRole("button", { name: "Xuất bản sao nhóm" }).click();
  const file = await download;
  const bytes = await readFile(await file.path());
  const backup = JSON.parse(bytes.toString("utf8"));
  expect(backup).toMatchObject({ format: "tengo-practice-groups", version: 1, userId: uid, workspaceId: jaId });
  expect(backup.groups).toHaveLength(2);
  expect(backup.groups[0]).toMatchObject({ name: groupA.name, ids: [first.id], completed: [first.id], pinnedAt: 1000 });
  expect(bytes.toString("utf8")).not.toContain(String(first.title));
  // Simulate another device with an existing, newer group of the same identity.
  await page.evaluate(({ a, b }) => {
    localStorage.setItem("tengo.saved-groups.v1:" + a.selection.userId + ":" + a.selection.workspaceId,
      JSON.stringify([{ ...b, name: "Tên trên máy mới" }]));
    localStorage.removeItem("tengo.library-group.v1:" + a.selection.userId + ":" + a.selection.workspaceId + ":" + a.selection.groupId);
  }, { a: groupA, b: groupB });
  await page.reload();
  await open.click();
  const upload = panel.getByLabel("Chọn tệp sao lưu nhóm");
  await upload.setInputFiles({ name: "wrong-scope.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...backup, workspaceId: enId })) });
  await expect(panel.getByRole("alert")).toContainText("Tệp thuộc tài khoản hoặc ngôn ngữ khác");
  await upload.setInputFiles({ name: "groups.json", mimeType: "application/json", buffer: bytes });
  await expect(panel.getByText("Có thể khôi phục 1 nhóm")).toBeVisible();
  await expect(panel.getByText("Bỏ qua 1 nhóm đã tồn tại.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await panel.getByRole("button", { name: "Xác nhận khôi phục" }).click();
  await expect(panel.getByRole("status")).toContainText("Đã khôi phục 1 nhóm");
  await expect(saved.getByText("Tên trên máy mới", { exact: true })).toBeVisible();
  const restored = saved.locator(".saved-group-row").filter({ hasText: groupA.name });
  await expect(restored.getByRole("button", { name: "Bỏ ghim nhóm" })).toBeVisible();
  await expect(restored.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  await page.reload();
  await expect(restored.getByText("Đã luyện hết", { exact: true })).toBeVisible();
  expect(state.requests.every(req => ["GET","HEAD"].includes(req.method))).toBe(true);
});

test.describe("phone group actions", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  test("group actions and save stay accessible during long-list scrolling", async ({ page }) => {
    const state = await organizationFixture(page);
    for (let index = 0; index < 50; index++) {
      const title = "Phone item " + index;
      state.tables.knowledge_items.push({
        ...state.first, id: crypto.randomUUID(), title, normalized_title: title,
        meaning: "Meaning " + index, attributes: { reading: title },
      });
    }
    state.tables.review_cards = [];
    await page.goto("/library/category/all");
    await page.getByRole("button", { name: "Chọn nhiều", exact: true }).tap();
    await page.getByRole("button", { name: "Chọn tất cả kết quả" }).tap();
    await expect(page.getByText("Đã chọn 53 mục", { exact: true })).toBeVisible();
    const toolbar = page.getByRole("region", { name: "Thao tác nhóm luyện tập" });
    const last = page.locator(".bulk-check").last();
    await last.evaluate(node => node.scrollIntoView({ block: "center" }));
    await expect.poll(() => toolbar.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const nav = document.querySelector(".bottom-nav")!.getBoundingClientRect();
      return rect.top >= 0 && rect.top < 50 && rect.bottom < nav.top;
    })).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await toolbar.getByRole("button", { name: "Luyện nhóm đã chọn" }).tap();
    const group = page.getByRole("region", { name: "Luyện nhóm đã chọn" });
    await expect(group.getByText("53 mục đã chọn", { exact: false })).toBeVisible();
    await group.getByRole("button", { name: "Sửa danh sách nhóm" }).tap();
    const editor = page.getByRole("region", { name: "Sửa danh sách nhóm" });
    const row = editor.locator(".group-member-row").nth(20);
    await row.evaluate(node => node.scrollIntoView({ block: "center" }));
    const footer = editor.locator(".group-members-footer");
    await expect.poll(() => footer.evaluate(node => {
      const rect = node.getBoundingClientRect();
      const nav = document.querySelector(".bottom-nav")!.getBoundingClientRect();
      return rect.top >= 0 && rect.bottom <= nav.top + 2;
    })).toBe(true);
    await row.getByRole("checkbox").tap();
    await expect(footer.getByText("52/1000 mục · Thêm 0 · Bỏ 1")).toBeVisible();
    await footer.getByRole("button", { name: "Lưu danh sách" }).tap();
    await expect(group.getByText("52 mục đã chọn", { exact: false })).toBeVisible();
    await page.reload();
    await expect(group.getByText("52 mục đã chọn", { exact: false })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
});
