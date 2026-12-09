import { test, expect, type Page } from "@playwright/test";
import { fixture } from "./fixture";
import { editorFixture } from "./editorFixture";
import { organizationFixture } from "./organizationFixture";

const field = (page: Page, name: string) =>
  page.getByRole("textbox", { name, exact: true });
const noOverflow = async (page: Page) =>
  expect(
    await page.evaluate(
      () =>
        document.documentElement.scrollWidth <=
        document.documentElement.clientWidth,
    ),
  ).toBe(true);
test("reserved scrollbar gutter fits all mobile widths", async ({ page }) => {
  await editorFixture(page);
  await page.goto("/library");
  await expect(
    page.getByRole("heading", { name: "Thư viện", exact: true }),
  ).toBeVisible();
  await page.addStyleTag({ content: "html { scrollbar-gutter: stable; }" });
  for (const width of [320, 375, 390, 430]) {
    await page.setViewportSize({ width, height: 844 });
    await noOverflow(page);
    expect(
      await page.evaluate(
        () =>
          document.body.getBoundingClientRect().width <=
          document.documentElement.getBoundingClientRect().width,
      ),
    ).toBe(true);
  }
});
for (const width of [320, 375, 390, 430]) {
  test(`acceptance ${width}px: multilingual editor, short viewport, dialog and navigation`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    const state = await editorFixture(page);
    await page.goto("/library/new");
    const title = field(page, "Tiêu đề");
    await title.dispatchEvent("compositionstart");
    await title.fill("日本語 中文 English");
    await title.press("Enter");
    expect(state.rows).toHaveLength(0);
    await title.dispatchEvent("compositionend", {
      data: "日本語 中文 English",
    });
    await field(page, "Nghĩa").fill("Tiếng Nhật・中文・English");
    for (let i = 1; i <= 3; i++) {
      await page
        .getByRole("button", { name: "Thêm ví dụ", exact: true })
        .click();
      await field(page, `Nội dung ví dụ ${i}`).fill("学習・学习・Learning");
      await field(page, `Bản dịch ${i}`).fill("Ví dụ đa ngôn ngữ");
    }
    await field(page, "Ghi chú").fill("日本語 中文 English\n".repeat(15));
    await expect(page.getByRole("status")).toContainText("Đã lưu bản nháp");
    expect(
      await title.evaluate((e) => parseFloat(getComputedStyle(e).fontSize)),
    ).toBeGreaterThanOrEqual(16);
    await noOverflow(page);
    // Reduced viewport is a layout simulation, not a real iOS keyboard test.
    await page.setViewportSize({ width, height: 500 });
    await field(page, "Ghi chú").click();
    await noOverflow(page);
    const save = page.getByRole("button", {
      name: "Lưu kiến thức",
      exact: true,
    });
    await expect(save).toBeInViewport();
    expect(
      await save.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return e.contains(
          document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2),
        );
      }),
    ).toBe(true);
    await save.click();
    await expect(
      page.getByRole("heading", {
        name: "日本語 中文 English",
        exact: true,
        level: 1,
      }),
    ).toBeVisible();
    expect(state.rows).toHaveLength(1);
    await page.getByRole("button", { name: "Xóa", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.x >= 0 &&
          r.right <= innerWidth &&
          r.y >= 0 &&
          r.bottom <= innerHeight
        );
      }),
    ).toBe(true);
    await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
    expect(state.rows[0].deleted_at).toBeNull();
    await page.setViewportSize({ width, height: 844 });
    await page.getByRole("link", { name: "Library", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Thư viện", exact: true }),
    ).toBeVisible();
    await noOverflow(page);
  });
  test(`acceptance ${width}px: compact filters, metadata form and confirmation dialog`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 844 });
    await organizationFixture(page);
    await page.goto("/library/category/all");
    await page.locator("summary").click();
    await page.getByRole("searchbox").fill("漢字");
    await noOverflow(page);
    await page.goto("/library/tags");
    await field(page, "Tên tag").fill("日本 中文 English");
    await page.getByRole("button", { name: "Tạo tag", exact: true }).click();
    await expect(page.locator(".metadata-list")).toContainText(
      "日本 中文 English",
    );
    await page
      .getByRole("button", { name: "Xóa 日本 中文 English", exact: true })
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    expect(
      await dialog.evaluate((e) => {
        const r = e.getBoundingClientRect();
        return (
          r.x >= 0 &&
          r.right <= innerWidth &&
          r.y >= 0 &&
          r.bottom <= innerHeight
        );
      }),
    ).toBe(true);
    await dialog.getByRole("button", { name: "Hủy", exact: true }).click();
    await noOverflow(page);
  });
}
test("network failure during login retains input and allows retry without private data access", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  let failed = true,
    privateCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/")) privateCalls++;
  });
  await page.route("**/auth/v1/token?grant_type=password", async (route) =>
    failed ? route.abort("failed") : route.fallback(),
  );
  await page.goto("/login");
  await field(page, "Email").fill("test@example.test");
  await field(page, "Mật khẩu").fill("test-only-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Kiểm tra kết nối");
  expect(privateCalls).toBe(0);
  await expect(field(page, "Email")).toHaveValue("test@example.test");
  failed = false;
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
});
test("expired session with rejected refresh returns to login without querying private tables", async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(() => {
    const key = "sb-127-auth-token",
      s = JSON.parse(localStorage.getItem(key)!);
    s.expires_at = Math.floor(Date.now() / 1000) - 60;
    const parts = s.access_token.split(".");
    parts[1] = btoa(
      JSON.stringify({
        sub: s.user.id,
        exp: s.expires_at,
        aud: "authenticated",
        role: "authenticated",
      }),
    ).replaceAll("=", "");
    s.access_token = parts.join(".");
    localStorage.setItem(key, JSON.stringify(s));
  });
  let privateCalls = 0,
    refreshes = 0;
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/")) privateCalls++;
  });
  await page.route(
    "**/auth/v1/token?grant_type=refresh_token",
    async (route) => {
      refreshes++;
      await route.fulfill({
        status: 400,
        headers: {
          "X-Supabase-Api-Version": "2024-01-01",
          "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
        },
        json: {
          code: "refresh_token_not_found",
          message: "Refresh Token Not Found",
        },
      });
    },
  );
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/login$/);
  await expect(
    page.getByRole("button", { name: "Đăng nhập", exact: true }),
  ).toBeVisible();
  expect(refreshes).toBeGreaterThan(0);
  expect(privateCalls).toBe(0);
});
test("logout clears cached workspace and a fresh login reads the latest server data", async ({
  page,
}) => {
  const state = await fixture(page, { signedIn: false });
  const login = async () => {
    await field(page, "Email").fill("test@example.test");
    await field(page, "Mật khẩu").fill("test-only-password");
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  };
  await page.goto("/login");
  await login();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/login$/);
  state.profile.display_name = "Server 日本 中文 English";
  await login();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Server 日本 中文 English/ }),
  ).toBeVisible();
});
