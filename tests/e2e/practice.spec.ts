import { speechFixture, speechCalls } from "./speechFixture";
import { test, expect, type Page } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, enId, uid } from "./fixture";
async function setup(page: Page, scheduled = false, mandarin = false, favorite = false) {
  const { tables, first, languages } = await organizationFixture(page);
  if (mandarin)
    Object.assign(languages[0], {
      language_code: "zh",
      name: "Chinese",
      native_name: "中文",
    });
  tables.knowledge_items.push({
    ...first,
    id: crypto.randomUUID(),
    title: "花",
    meaning: "hoa",
  });
  const due = {
    ...first,
    id: crypto.randomUUID(),
    knowledge_item_id: first.id,
    direction: "forward",
    due_at: "2026-12-10T00:00:00Z",
    state: 2,
    revision: 7,
    suspended: false,
    content_revision: first.updated_at,
  };
  tables.review_cards = scheduled ? [due] : [];
  if (favorite) first.favorite_at = "2026-12-24T00:00:00Z";
  const commands: string[] = [];
  const reviews: Record<string, unknown>[] = [];
  const manual: Record<string, unknown>[] = [];
  const base = "http://127.0.0.1:54321";
  await page.route(base + "/rest/v1/rpc/practice_queue", (r) =>
    r.fulfill({
      json: {
        server_now: "2026-12-14T00:00:00Z",
        review_remaining: 17,
        new_remaining: 4,
        needs_refresh: [],
        cards: tables.review_cards,
      },
    }),
  );
  await page.route(base + "/rest/v1/rpc/practice_command", (r) => {
    const {
      p_command: cmd,
      p_payload: p,
      p_language_id: lang,
    } = r.request().postDataJSON();
    expect(lang).toBe(jaId);
    commands.push(cmd);
    if (cmd === "manual_answer") manual.push(p);
    const item = tables.knowledge_items.find(
      (i) => i.id === p.knowledge_item_id,
    );
    return r.fulfill({
      json:
        cmd === "ensure_card"
          ? {
              id: crypto.randomUUID(),
              suspended: false,
              revision: 0,
              state: 0,
              content_revision: item?.updated_at,
            }
          : cmd === "finish"
            ? {
                answer_count: manual.length || 1,
                correct_count: manual.length ? manual.filter(answer => answer.is_correct).length : 1,
                accuracy: manual.length ? manual.filter(answer => answer.is_correct).length / manual.length : 1,
                total_response_ms: 2750,
              }
            : { id: p.session_id },
    });
  });
  await page.route(base + "/functions/v1/practice-review", (r) => {
    reviews.push(r.request().postDataJSON());
    return !scheduled && reviews.length === 1
      ? r.fulfill({ status: 503, json: { error: "test" } })
      : r.fulfill({ json: { id: crypto.randomUUID() } });
  });
  await page.goto(favorite ? "/practice?favorite=1" : "/practice");
  await expect(page.getByText("3 / 20", { exact: true })).toBeVisible();
  return { commands, reviews, manual, first };
}
const fits = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
for (const width of [320, 1440])
  test(
    "FSRS filtered session with idempotent retry " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      const state = await setup(page);
      await page
        .getByRole("combobox", { name: "Danh mục", exact: true })
        .selectOption("vocabulary");
      await page
        .getByRole("combobox", { name: "Chủ đề", exact: true })
        .selectOption({ label: "Nhật ngữ" });
      await page
        .getByRole("combobox", { name: "Cấp độ", exact: true })
        .selectOption({ label: "N5" });
      const start = page.getByRole("button", { name: "Bắt đầu · 1 câu" });
      await expect(start).toBeEnabled();
      await fits(page);
      await page.screenshot({
        path: test.info().outputPath("dashboard.png"),
        fullPage: true,
      });
      expect(state.commands).toEqual([]);
      await start.click();
      const face = page.locator(".practice-face");
      await expect(face).toContainText("漢字 日本");
      await face.click();
      await expect(face).toContainText("chữ Hán");
      await expect(page.locator(".practice-ratings button")).toHaveCount(4);
      await fits(page);
      await page.screenshot({
        path: test.info().outputPath("flash.png"),
        fullPage: true,
      });
      await page.getByRole("button", { name: /Good/ }).click();
      await page.getByRole("button", { name: "Thử lưu lại" }).click();
      await page.getByText("Xem tổng kết").click();
      await expect(page.getByText("Tổng kết phiên")).toBeVisible();
      expect(state.commands).toEqual(["start", "ensure_card", "finish"]);
      expect(state.reviews).toHaveLength(2);
      expect(state.reviews[0]).toEqual(state.reviews[1]);
      expect(state.reviews[0]).toMatchObject({
        rating: 3,
        language_id: jaId,
        expected_revision: 0,
      });
    },
  );
test("workspace switch and independent manual quiz", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page);
  const language = page.getByLabel("Ngôn ngữ luyện tập");
  await language.selectOption(enId);
  await page.getByText("Trắc nghiệm", { exact: true }).click();
  await expect(page.getByText(/Cần ít nhất 4/)).toBeVisible();
  await language.selectOption(jaId);
  await page.getByText("Trắc nghiệm", { exact: true }).click();
  await page.getByLabel("Số câu").fill("1");
  await page
    .getByRole("combobox", { name: "Cấp độ", exact: true })
    .selectOption({ label: "N5" });
  await page.getByRole("button", { name: /Bắt đầu/ }).click();
  await expect(page.locator(".practice-pair button")).toHaveCount(4);
  await fits(page);
  await page.screenshot({
    path: test.info().outputPath("quiz.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: /chữ Hán/ }).click();
  await expect(page.getByText("Chính xác!")).toBeVisible();
  await page.getByText("Xem tổng kết").click();
  await expect(page.getByText(/Lịch FSRS không thay đổi/)).toBeVisible();
  expect(state.manual[0]).toMatchObject({
    knowledge_item_id: state.first.id,
    is_correct: true,
  });
  expect(state.commands).toEqual(["start", "manual_answer", "finish"]);
  expect(state.reviews).toHaveLength(0);
});
test("scheduled card uses its original revision and advances before early finish", async ({
  page,
}) => {
  const state = await setup(page, true);
  await page.getByLabel("Số câu").fill("2");
  await page.getByRole("button", { name: /Bắt đầu · 2/ }).click();
  await expect(page.locator(".practice-face")).toContainText("漢字 日本");
  await page.getByText("Lật thẻ").click();
  await page.getByRole("button", { name: /Hard/ }).click();
  await page.getByText("Câu tiếp theo").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Tiến độ phiên" }),
  ).toHaveAttribute("value", "1");
  page.once("dialog", (d) => d.accept());
  await page.getByText("Kết thúc sớm").click();
  await expect(page.getByText("1 / 2 câu")).toBeVisible();
  expect(state.reviews[0]).toMatchObject({ expected_revision: 7, rating: 2 });
  expect(state.commands).toEqual(["start", "finish"]);
});
test("reload after a lost response retains exact FSRS request and clears after finish", async ({
  page,
}) => {
  const state = await setup(page);
  await page.getByLabel("Số câu").fill("1");
  await page.getByRole("button", { name: /Bắt đầu/ }).click();
  await page.getByText("Lật thẻ").click();
  await page.getByRole("button", { name: /Easy/ }).click();
  await expect(page.getByRole("button", { name: "Thử lưu lại" })).toBeVisible();
  await page.reload();
  await page.getByText("Tiếp tục phiên").click();
  await expect(page.getByText("Mặt sau")).toBeVisible();
  await page.getByRole("button", { name: "Thử lưu lại" }).click();
  await page.getByText("Xem tổng kết").click();
  await expect(page.getByText("Tổng kết phiên")).toBeVisible();
  expect(state.commands.filter((c) => c === "ensure_card")).toHaveLength(1);
  expect(state.reviews).toHaveLength(2);
  expect(state.reviews[1]).toEqual(state.reviews[0]);
  await page.reload();
  await expect(page.getByRole("button", { name: /Bắt đầu/ })).toBeVisible();
});
test("offline quiz, workspace isolation, retry and restored progress", async ({
  page,
  context,
}) => {
  const state = await setup(page);
  await page.getByText("Trắc nghiệm", { exact: true }).click();
  await page.getByLabel("Số câu").fill("2");
  await page.getByRole("button", { name: /Bắt đầu/ }).click();
  const options = page.locator(".practice-pair button");
  await expect(options).toHaveCount(4);
  await context.setOffline(true);
  await expect(page.getByText(/Mất kết nối/)).toBeVisible();
  await options.first().click();
  await expect(page.getByRole("button", { name: "Thử lưu lại" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Kết thúc sớm" })).toBeDisabled();
  await expect(page.getByRole("button", { name: "Câu tiếp theo" })).toHaveCount(0);
  expect(state.manual).toHaveLength(0);
  await context.setOffline(false);
  await page.reload();
  await page.getByLabel("Ngôn ngữ luyện tập").selectOption(enId);
  await expect(page.getByText("Tiếp tục phiên")).toHaveCount(0);
  await page.getByLabel("Ngôn ngữ luyện tập").selectOption(jaId);
  await page.getByText("Tiếp tục phiên").click();
  await page.getByRole("button", { name: "Thử lưu lại" }).click();
  await page.getByText("Câu tiếp theo").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  const order = await options.allTextContents();
  await page.reload();
  await page.getByText("Tiếp tục phiên").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  await expect(options).toHaveText(order);
  expect(state.manual).toHaveLength(1);
});

test("pronunciation does not reveal reverse flashcard or mutate FSRS", async ({
  page,
}) => {
  await speechFixture(page);
  const state = await setup(page);
  await page.getByLabel("Chiều thẻ").selectOption("reverse");
  await page.getByLabel("Số câu").fill("1");
  await page.getByRole("button", { name: /Bắt đầu/ }).click();
  const face = page.locator(".practice-face");
  await expect(face).toBeVisible();
  await expect(page.getByRole("button", { name: "Nghe phát âm" })).toHaveCount(
    0,
  );
  await face.click();
  const target = await face.locator("strong").innerText();
  await page.getByRole("button", { name: "Nghe phát âm" }).click();
  expect((await speechCalls(page)).at(-1)?.text).toBe(target);
  expect(state.commands).toEqual(["start"]);
  expect(state.reviews).toHaveLength(0);
  await face.click();
  await expect(page.getByRole("button", { name: "Dừng phát âm" })).toHaveCount(
    0,
  );
});

test("Mandarin practice fallback does not submit a review", async ({
  page,
}) => {
  await speechFixture(page);
  const state = await setup(page, false, true);
  await page.getByLabel("Số câu").fill("1");
  await page.getByRole("button", { name: /Bắt đầu/ }).click();
  const target = await page.locator(".practice-face strong").innerText();
  await page.getByRole("button", { name: "Nghe phát âm" }).click();
  expect((await speechCalls(page)).at(-1)).toMatchObject({
    text: target,
    lang: "zh-CN",
  });
  expect(state.commands).toEqual(["start"]);
  expect(state.reviews).toHaveLength(0);
});

test("favorite practice filters questions without changing FSRS", async ({ page }) => {
  const state = await setup(page, false, false, true);
  const filter = page.getByRole("checkbox", { name: "Chỉ mục yêu thích" });
  await expect(filter).toBeChecked();
  await expect(page.getByRole("button", { name: "Bắt đầu · 1 câu" })).toBeEnabled();
  await page.getByText("Trắc nghiệm", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Bắt đầu · 1 câu" })).toBeEnabled();
  await filter.uncheck();
  await expect(page.getByRole("button", { name: "Bắt đầu · 4 câu" })).toBeEnabled();
  await filter.check();
  await page.getByRole("button", { name: "Bắt đầu · 1 câu" }).click();
  await expect(page.getByText("漢字 日本", { exact: true })).toBeVisible();
  expect(state.reviews).toHaveLength(0);
});


test("custom exam uses topic, level and kind; delays feedback and never changes FSRS", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 844 });
  const state = await setup(page);
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Tạo đề kiểm tra" })).toBeVisible();
  await page.getByRole("combobox", { name: "Danh mục", exact: true }).selectOption("vocabulary");
  await page.getByRole("combobox", { name: "Chủ đề", exact: true }).selectOption({ label: "Nhật ngữ" });
  await page.getByRole("combobox", { name: "Cấp độ", exact: true }).selectOption({ label: "N5" });
  await page.getByLabel("Số câu").fill("10");
  await expect(page.getByText("Chỉ có 1 câu phù hợp. Đề sẽ gồm 1 câu.")).toBeVisible();
  await fits(page);
  await page.getByRole("button", { name: "Bắt đầu kiểm tra · 1 câu" }).click();
  await expect(page.locator(".practice-face")).toContainText("漢字 日本");
  await expect(page.locator(".practice-pair button")).toHaveCount(4);
  const recorded = await page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "[]"), "tengo.exam.history.v1:" + uid + ":" + jaId);
  expect(recorded).toHaveLength(1);
  expect(recorded[0].total).toBe(1);
  await page.getByRole("button", { name: /hoa/ }).click();
  await expect(page.getByText("Đã lưu câu trả lời.")).toBeVisible();
  await expect(page.locator(".practice-pair .right")).toHaveCount(0);
  await expect(page.getByText(/Chưa đúng. Đáp án là/)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nghe phát âm" })).toHaveCount(0);
  await page.getByRole("button", { name: "Nộp bài" }).click();
  await expect(page.getByRole("heading", { name: "Kết quả kiểm tra" })).toBeVisible();
  await expect(page.getByText("0 câu đúng · 0% · 3 giây")).toBeVisible();
  await expect(page.getByText("Sai · Câu trả lời: hoa")).toBeVisible();
  await expect(page.getByText("Đáp án đúng: chữ Hán")).toBeVisible();
  await expect(page.getByText(/Lịch FSRS không thay đổi/)).toBeVisible();
  await fits(page);
  expect(state.manual[0]).toMatchObject({ knowledge_item_id: state.first.id, is_correct: false });
  expect(state.commands).toEqual(["start", "manual_answer", "finish"]);
  expect(state.reviews).toHaveLength(0);
});

test("custom exam resumes after reload without revealing answers or losing previous choices", async ({ page }) => {
  const state = await setup(page);
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await page.getByRole("combobox", { name: "Chủ đề", exact: true }).selectOption({ label: "Nhật ngữ" });
  await page.getByLabel("Số câu").fill("2");
  await page.getByRole("button", { name: "Bắt đầu kiểm tra · 2 câu" }).click();
  const options = page.locator(".practice-pair button");
  await expect(options).toHaveCount(4);
  const firstChoice = (await options.first().innerText()).slice(4);
  await options.first().click();
  await expect(page.getByText("Đã lưu câu trả lời.")).toBeVisible();
  await page.getByText("Câu tiếp theo").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  const order = await options.allTextContents();
  await page.reload();
  await expect(page.getByText("Kiểm tra · Câu 2 / 2")).toBeVisible();
  await page.getByText("Tiếp tục phiên").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  await expect(options).toHaveText(order);
  await options.first().click();
  await expect(page.getByText("Đã lưu câu trả lời.")).toBeVisible();
  await expect(page.locator(".practice-pair .right")).toHaveCount(0);
  await page.getByRole("button", { name: "Nộp bài" }).click();
  const detail = page.getByRole("region", { name: "Chi tiết bài kiểm tra" });
  await expect(detail.locator("article")).toHaveCount(2);
  await expect(detail.locator("article").first()).toContainText("Câu trả lời: " + firstChoice);
  expect(state.manual).toHaveLength(2);
  expect(state.reviews).toHaveLength(0);
});


test("timed exam keeps its deadline across reload and auto-submits answered questions when expired", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const state = await setup(page);
  await page.getByRole("button", { name: "Kiểm tra", exact: true }).click();
  await page.getByRole("combobox", { name: "Chủ đề", exact: true }).selectOption({ label: "Nhật ngữ" });
  await page.getByLabel("Số câu").fill("2");
  await page.getByRole("combobox", { name: "Giới hạn thời gian", exact: true }).selectOption("5");
  await page.getByRole("button", { name: "Bắt đầu kiểm tra · 2 câu" }).click();
  await expect(page.getByRole("timer", { name: "Thời gian còn lại" })).toHaveText(/^0[45]:[0-5]\d$/);
  const front = await page.locator(".practice-face strong").innerText();
  const correct = front === "漢字 日本" ? "chữ Hán" : "tiếng Trung";
  await page.getByRole("button", { name: new RegExp(correct) }).click();
  await expect(page.getByText("Đã lưu câu trả lời.")).toBeVisible();
  await page.getByText("Câu tiếp theo").click();
  await expect(page.getByText("Câu 2 / 2")).toBeVisible();
  await fits(page);
  // Simulate time spent away from the application without an actual five-minute wait.
  const deadline = await page.evaluate(key => {
    const saved = JSON.parse(localStorage.getItem(key)!);
    const original = saved.deadlineAt;
    saved.deadlineAt = Date.now() - 1000;
    localStorage.setItem(key, JSON.stringify(saved));
    return original;
  }, "tengo.practice.v1:" + uid + ":" + jaId);
  expect(deadline).toBeGreaterThan(Date.now());
  await page.reload();
  await page.getByText("Tiếp tục phiên").click();
  await expect(page.getByRole("heading", { name: "Kết quả kiểm tra" })).toBeVisible();
  await expect(page.getByText("Điểm toàn đề: 1/2 · 50%")).toBeVisible();
  await expect(page.getByText("Chưa trả lời 1 câu.")).toBeVisible();
  await expect(page.getByRole("region", { name: "Chi tiết bài kiểm tra" }).locator("article")).toHaveCount(1);
  expect(state.manual).toHaveLength(1);
  expect(state.commands.filter(command => command === "finish")).toHaveLength(1);
  expect(state.reviews).toHaveLength(0);
});


test("mobile practice swipe only advances a saved question and keeps submit explicit", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 650 });
  const state = await setup(page);
  await page.getByRole("button", { name: "Trắc nghiệm", exact: true }).click();
  await page.getByRole("spinbutton", { name: "Số câu" }).fill("2");
  await page.getByRole("button", { name: "Bắt đầu · 2 câu" }).click();
  const face = page.locator(".practice-face");
  await expect(face).toBeVisible();
  async function swipe(dx: number, dy: number) {
    // The same touch-shaped DOM events work in Chromium and WebKit.
    await face.evaluate((element, { dx, dy }) => {
      const start = { identifier: 7, clientX: 190, clientY: 150 };
      const finish = { identifier: 7, clientX: 190 + dx, clientY: 150 + dy };
      const down = new Event("touchstart", { bubbles: true, cancelable: true });
      Object.defineProperty(down, "touches", { value: [start] });
      element.dispatchEvent(down);
      const up = new Event("touchend", { bubbles: true, cancelable: true });
      Object.defineProperty(up, "touches", { value: [] });
      Object.defineProperty(up, "changedTouches", { value: [finish] });
      element.dispatchEvent(up);
    }, { dx, dy });
  }
  await swipe(-120, 3);
  await expect(page.getByText("Câu 1 / 2", { exact: true })).toBeVisible();
  expect(state.manual).toHaveLength(0);
  await page.locator(".practice-pair button").first().click();
  const nav = page.getByRole("group", { name: "Điều hướng câu hỏi" });
  await expect(nav.getByRole("button", { name: "Câu tiếp theo" })).toBeEnabled();
  await expect.poll(() => nav.evaluate(element => getComputedStyle(element).position)).toBe("sticky");
  await expect.poll(() => nav.evaluate(element => {
    const appNav = document.querySelector(".bottom-nav");
    const box = element.getBoundingClientRect();
    return !!appNav && box.bottom <= appNav.getBoundingClientRect().top + 2 && box.top >= 0;
  })).toBe(true);
  await fits(page);
  await swipe(120, 3);
  await swipe(-10, -120);
  await expect(page.getByText("Câu 1 / 2", { exact: true })).toBeVisible();
  await swipe(-120, 3);
  await expect(page.getByText("Câu 2 / 2", { exact: true })).toBeVisible();
  expect(state.manual).toHaveLength(1);
  await page.locator(".practice-pair button").first().click();
  const finish = page.getByRole("button", { name: "Xem tổng kết" });
  await expect(finish).toBeEnabled();
  await swipe(-120, 3);
  await expect(finish).toBeEnabled();
  expect(state.commands).not.toContain("finish");
  await finish.click();
  await expect(page.getByText("Tổng kết phiên")).toBeVisible();
  expect(state.commands).toEqual(["start", "manual_answer", "manual_answer", "finish"]);
  expect(state.reviews).toHaveLength(0);
});
