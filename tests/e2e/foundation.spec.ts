import { test, expect } from "@playwright/test";
import { fixture, jaId, enId } from "./fixture";
test("unauthenticated deep link is protected and login restores session", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  await page.goto("/settings/account");
  await expect(page).toHaveURL(/login$/);
  await page.getByLabel("Email", { exact: true }).fill("test@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password-only");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
});
test("onboarding resumes draft, requires explicit choice, and persists selected workspaces", async ({
  page,
}) => {
  await fixture(page, { onboarded: false });
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/onboarding$/);
  await expect(page.getByRole("checkbox", { checked: true })).toHaveCount(0);
  await page.getByLabel("1. Tên hiển thị").fill("Linh");
  await page.getByRole("checkbox", { name: /Japanese/ }).check();
  await page.reload();
  await expect(page.getByLabel("1. Tên hiển thị")).toHaveValue("Linh");
  await expect(page.getByRole("checkbox", { name: /Japanese/ })).toBeChecked();
  await page.getByLabel("5. Workspace mặc định").selectOption("ja");
  await page.getByRole("button", { name: "Bắt đầu hành trình" }).click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Linh/ }),
  ).toBeVisible();
});
test("workspace switching, edits, duplicate prevention, archive/restore and settings persistence", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/dashboard");
  await page.locator(".sidebar select").selectOption(enId);
  await expect(page.locator(".journey-card h2")).toHaveText("English");
  await page.goto("/settings/languages");
  await page
    .getByRole("button", { name: "Thêm ngôn ngữ", exact: true })
    .click();
  await page.getByLabel("Mã ngôn ngữ").fill("fr");
  await page.getByLabel("Tên hiển thị", { exact: true }).fill("French");
  await page.getByLabel("Tên bản ngữ").fill("Français");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(
    page.getByRole("heading", { name: "French", exact: true }),
  ).toBeVisible();
  const french = page.locator(".language-card").filter({
    has: page.getByRole("heading", { name: "French", exact: true }),
  });
  await french.getByRole("button", { name: "Chỉnh sửa" }).click();
  await page.getByLabel("Tên hiển thị", { exact: true }).fill("Tiếng Pháp");
  await page.getByLabel("Phút học / ngày").fill("30");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(
    page.getByRole("heading", { name: "Tiếng Pháp", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Thêm ngôn ngữ", exact: true })
    .click();
  await page.getByLabel("Mã ngôn ngữ").fill("ja");
  await page.getByLabel("Tên hiển thị", { exact: true }).fill("Japanese");
  await page.getByLabel("Tên bản ngữ").fill("日本語");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("alert")).toContainText("đã tồn tại");
  await page.getByRole("button", { name: "Hủy", exact: true }).click();
  const english = page.locator(".language-card").filter({
    has: page.getByRole("heading", { name: "English", exact: true }),
  });
  await english.getByRole("button", { name: "Lưu trữ", exact: true }).click();
  await expect(
    english.getByRole("button", { name: "Khôi phục" }),
  ).toBeVisible();
  await expect(page.locator(".sidebar select")).toHaveValue(jaId);
  await english.getByRole("button", { name: "Khôi phục" }).click();
  await expect(
    english.getByRole("button", { name: "Lưu trữ", exact: true }),
  ).toBeVisible();
  await page.goto("/settings");
  await page.getByLabel("Giao diện").selectOption("dark");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.getByLabel("Giao diện")).toHaveValue("dark");
  await page.getByLabel("Giao diện").selectOption("light");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.emulateMedia({ colorScheme: "dark" });
  await page.getByLabel("Giao diện").selectOption("system");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.getByRole("link", { name: "Tài khoản", exact: true }).click();
  await page.getByLabel("Tên hiển thị").fill("Mai Anh");
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByRole("status")).toHaveText("Đã hoàn tất.");
  await page.reload();
  await expect(page.getByLabel("Tên hiển thị")).toHaveValue("Mai Anh");
});
for (const width of [320, 375, 390, 430, 768, 1024, 1440])
  test(`responsive navigation and deep-link refresh at ${width}px`, async ({
    page,
  }) => {
    test.setTimeout(60000);
    await page.setViewportSize({ width, height: 900 });
    await fixture(page);
    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    const nav = page.getByRole("navigation", {
      name: width < 1024 ? "Điều hướng di động" : "Điều hướng chính",
    });
    await expect(nav).toBeVisible();
    await nav.getByRole("link", { name: "Library", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Thư viện", exact: true }),
    ).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Thư viện", exact: true }),
    ).toBeVisible();
    await page.goBack();
    await page
      .locator(width < 1024 ? ".mobile-header .wordmark" : ".sidebar .wordmark")
      .click();
    await expect(page).toHaveURL(/dashboard$/);
    await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
    await page.screenshot({
      path: `docs/preview-${width}.png`,
      fullPage: true,
    });
    if (width === 390)
      await page.screenshot({ path: "docs/preview-mobile.png" });
    if (width < 1024) {
      await expect
        .poll(async () => {
          await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
          const footer = await page.locator(".page-footer").boundingBox();
          const bottom = await nav.boundingBox();
          return !!footer && !!bottom && footer.y + footer.height < bottom.y;
        })
        .toBe(true);
      await expect(
        page.getByRole("navigation", { name: "Điều hướng chính" }),
      ).not.toBeVisible();
    } else
      await expect(
        page.getByRole("navigation", { name: "Điều hướng di động" }),
      ).not.toBeVisible();
    for (const route of [
      "/settings",
      "/settings/account",
      "/settings/languages",
      "/practice",
      "/ai-tutor",
      "/statistics",
    ]) {
      await page.goto(route);
      await expect(page.locator("h1")).toBeVisible();
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
  });
test("network error supports retry and loading is visible", async ({
  page,
}) => {
  await fixture(page);
  let fail = true;
  await page.route("**/rest/v1/rpc/initialize_account", async (route) => {
    if (fail)
      await route.fulfill({
        status: 503,
        json: { message: "test-only network failure" },
      });
    else await route.fulfill({ status: 200, json: null });
  });
  await page.goto("/dashboard");
  await expect(page.getByRole("status")).toBeVisible();
  await expect(page.getByRole("alert")).toBeVisible();
  fail = false;
  await page.getByRole("button", { name: "Thử lại" }).click();
  await expect(page.getByRole("heading", { name: /Xin chào/ })).toBeVisible();
});
test("empty workspace keeps navigation available and unknown URLs return 404", async ({
  page,
}) => {
  const state = await fixture(page);
  state.languages.forEach((l) => {
    l.is_archived = true;
  });
  state.settings.active_language_id = null;
  await page.goto("/dashboard");
  await expect(
    page.getByRole("link", { name: "Thêm ngôn ngữ", exact: true }),
  ).toBeVisible();
  await page.goto("/unknown-page");
  await expect(page.getByRole("heading", { name: /404/ })).toBeVisible();
  await page.getByRole("link", { name: "Về Dashboard" }).click();
  await expect(page).toHaveURL(/dashboard$/);
});
