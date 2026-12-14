import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { enId, jaId, uid, fixture } from "./fixture";
import { ALGORITHM_VERSION } from "../../src/lib/fsrs/version";
test.use({ timezoneId: "UTC" });
for (const width of [320, 390, 1440])
  test(
    "statistics filters, charts and isolation at " + width,
    async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({
        colorScheme: width === 390 ? "dark" : "light",
      });
      const { tables, first, requests } = await organizationFixture(page);
      const now = Date.now(),
        day = 86400000;
      const row = () => ({
        id: crypto.randomUUID(),
        user_id: uid,
        language_id: jaId,
        deleted_at: null,
      });
      const session = {
        ...row(),
        mode: "fsrs",
        started_at: new Date(now - day).toISOString(),
        ended_at: new Date(now).toISOString(),
      };
      tables.practice_sessions = [session];
      tables.review_cards = [-1, 2].map((n) => ({
        ...row(),
        knowledge_item_id: first.id,
        content_revision: first.updated_at,
        state: 2,
        algorithm_version: ALGORITHM_VERSION,
        due_at: new Date(now + day * n).toISOString(),
        last_review_at: new Date(now - 2 * day).toISOString(),
        stability: 4,
        difficulty: 4,
        stability_fast: 0.1,
        suspended: false,
      }));
      tables.practice_answers = Array.from({ length: 20 }, (_, i) => ({
        ...row(),
        session_id: session.id,
        knowledge_item_id: i % 2 ? tables.knowledge_items[1].id : first.id,
        response_ms: 1500,
        answered_at: new Date(now - Math.floor(i / 4) * day).toISOString(),
        is_correct: i % 2 === 0,
      }));
      await page.route("**/rest/v1/rpc/statistics_summary", (route) => {
        const {
          p_language_id: workspace,
          p_kind,
          p_topic,
          p_level,
        } = route.request().postDataJSON();
        if (workspace === enId)
          return route.fulfill({
            json: {
              account: uid,
              workspace,
              timezone: "UTC",
              today: new Date(now).toISOString().slice(0, 10),
              total: 1,
              learned: 0,
              due: 0,
              days: {},
              kinds: {},
              history: [],
              sessions: 0,
              ms: 0,
              correct: 0,
              forecast: {},
              distribution: [1, 0, 0, 0],
              memory: [],
            },
          });
        expect(workspace).toBe(jaId);
        const filtered = p_kind === "vocabulary" && !!p_topic && !!p_level;
        const count = filtered ? 10 : 20;
        const days = Object.fromEntries(
          Array.from({ length: 5 }, (_, i) => [
            new Date(now - i * day).toISOString().slice(0, 10),
            count / 5,
          ]),
        );
        return route.fulfill({
          json: {
            account: uid,
            workspace,
            timezone: "UTC",
            today: new Date(now).toISOString().slice(0, 10),
            total: filtered ? 1 : 3,
            learned: 2,
            due: 1,
            days,
            kinds: { vocabulary: 1 },
            history: [{ ...session, count, correct: 10, ms: count * 1500 }],
            sessions: 1,
            ms: count * 1500,
            correct: 10,
            forecast: { 2: 1 },
            distribution: [filtered ? 0 : 2, 0, 1, 0],
            memory: [[172800, 4, 0.1, 4, 2]],
          },
        });
      });
      const scope = page.locator(".stats");
      const kpis = scope.locator(".stats-kpis strong");
      await page.goto("/statistics");
      await expect(kpis).toHaveText(["3", "2", "1", "30 giây"]);
      await expect(scope.getByText("5 ngày liên tiếp")).toBeVisible();
      await expect(scope.getByText("50%", { exact: true })).toBeVisible();
      await expect(scope.locator(".stats-heat button")).toHaveCount(84);
      await expect(scope.locator(".stats-horizons strong")).toHaveText([
        "1 thẻ",
        "1 thẻ",
      ]);
      // Capture the entire mobile report without placing the fixed navigation across the chart.
      if (width < 600)
        await page.setViewportSize({
          width,
          height: await page.evaluate(
            () => document.documentElement.scrollHeight,
          ),
        });
      await page.screenshot({
        path: test.info().outputPath("statistics.png"),
        fullPage: true,
      });
      if (width < 600) await page.setViewportSize({ width, height: 844 });
      for (const [label, n] of [
        ["Tuần", 8],
        ["Tháng", 6],
        ["Ngày", 7],
      ] as const) {
        await scope.getByRole("button", { name: label, exact: true }).click();
        await expect(scope.locator(".stats-bars b")).toHaveCount(n);
      }
      await scope.getByRole("button", { name: /30 ngày/ }).click();
      await expect(scope.locator(".stats-future button")).toHaveCount(30);
      const select = (name: string) =>
        scope.getByRole("combobox", { name, exact: true });
      await select("Danh mục").selectOption("vocabulary");
      await select("Chủ đề").selectOption({ label: "Nhật ngữ" });
      await select("Cấp độ").selectOption({ label: "N5" });
      await expect(kpis).toHaveText(["1", "2", "1", "15 giây"]);
      await expect(scope.locator(".stats-session")).toContainText(
        "10 / 10 đúng",
      );
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      await select("Ngôn ngữ thống kê").selectOption(enId);
      await expect(kpis).toHaveText(["1", "0", "0", "0 giây"]);
      await expect(scope.getByText("Chưa có phiên luyện tập.")).toBeVisible();
      for (const { url, method } of requests) {
        expect(method).toBe("GET");
        expect(url.searchParams.get("user_id")).toBe("eq." + uid);
        expect(["eq." + jaId, "eq." + enId]).toContain(
          url.searchParams.get("language_id"),
        );
      }
    },
  );
test("statistics distinguishes failed requests from empty history", async ({
  page,
}) => {
  await fixture(page);
  let fail = true;
  await page.route("**/rest/v1/rpc/statistics_summary", (route) =>
    fail
      ? route.fulfill({
          status: 403,
          json: { code: "42501", message: "forbidden" },
        })
      : route.fallback(),
  );
  await page.goto("/statistics");
  await expect(page.getByRole("alert")).toContainText("Không thể tải thống kê");
  await expect(page.locator(".stats-kpis")).toHaveCount(0);
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.locator(".stats-scores strong")).toHaveText(["—", "—"]);
  await expect(page.getByText("Chưa có phiên luyện tập.")).toBeVisible();
});

test("Dashboard shares the workspace report with Statistics until refreshed", async ({
  page,
}) => {
  await fixture(page);
  let requests = 0;
  await page.route("**/rest/v1/rpc/statistics_summary", (route) => {
    requests++;
    return route.fallback();
  });
  await page.goto("/dashboard");
  await expect(page.getByText("0 thẻ đến hạn")).toBeVisible();
  await page.getByRole("link", { name: "Xem thống kê" }).click();
  await expect(page.locator(".stats-kpis strong")).toHaveCount(4);
  expect(requests).toBe(1);
  await page.getByRole("button", { name: "Cập nhật thống kê" }).click();
  await expect.poll(() => requests).toBe(2);
});
