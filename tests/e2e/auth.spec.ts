import { test, expect } from "@playwright/test";
import { fixture } from "./fixture";
test("registration requests email confirmation and forgot password returns neutral feedback", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  await page.goto("/register");
  await page.getByLabel("Email", { exact: true }).fill("new@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("long-test-password");
  await page
    .getByRole("button", { name: "Tạo tài khoản", exact: true })
    .click();
  await expect(
    page.getByText("Kiểm tra email để xác minh tài khoản, sau đó đăng nhập."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Quên mật khẩu?", exact: true }).click();
  await expect(
    page.getByText("Kiểm tra email để xác minh tài khoản, sau đó đăng nhập."),
  ).toHaveCount(0);
  await page.getByLabel("Email", { exact: true }).fill("new@example.test");
  await page.getByRole("button", { name: "Gửi email khôi phục" }).click();
  await expect(
    page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn khôi phục."),
  ).toBeVisible();
});
test("recovery saves a new password, signs out and allows a fresh password login", async ({
  page,
}) => {
  await fixture(page);
  await page.goto("/auth/callback?next=reset-password");
  await expect(
    page.getByRole("heading", { name: "Đặt mật khẩu mới" }),
  ).toBeVisible();
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill("new-long-test-password");
  await page.getByRole("button", { name: "Lưu mật khẩu mới" }).click();
  await expect(page).toHaveURL(/login$/);
  await expect(
    page.getByText(
      "Mật khẩu đã được cập nhật. Hãy đăng nhập bằng mật khẩu mới.",
    ),
  ).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("test@example.test");
  await page
    .getByLabel("Mật khẩu", { exact: true })
    .fill("new-long-test-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
  await page.goto("/settings");
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/login$/);
});

test("invalid credentials display a recovery hint without loading private workspace", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  let workspaceCalls = 0;
  page.on("request", (r) => {
    if (r.url().includes("/rest/v1/")) workspaceCalls++;
  });
  await page.route("**/auth/v1/token?grant_type=password", (route) =>
    route.fulfill({
      status: 400,
      headers: {
        "X-Supabase-Api-Version": "2024-01-01",
        "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
      },
      json: {
        code: "invalid_credentials",
        message: "Invalid login credentials",
      },
    }),
  );
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill("test@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("incorrect-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Email hoặc mật khẩu không đúng.",
  );
  await expect(page.getByRole("alert")).toContainText("Quên mật khẩu?");
  await expect(page).toHaveURL(/login$/);
  expect(workspaceCalls).toBe(0);
});

test("an unfinished recovery returns to reset instead of login or workspace", async ({
  page,
}) => {
  await fixture(page);
  await page.addInitScript(() => sessionStorage.setItem("tengo-recovery", "1"));
  await page.goto("/login");
  await expect(page).toHaveURL(/reset-password$/);
  await expect(
    page.getByRole("button", { name: "Lưu mật khẩu mới" }),
  ).toBeVisible();
  await expect(page.getByLabel("Mật khẩu", { exact: true })).toHaveAttribute(
    "autocomplete",
    "new-password",
  );
  await page.goto("/dashboard");
  await expect(page).toHaveURL(/reset-password$/);
  await page
    .getByRole("button", { name: "Hủy khôi phục và đăng xuất" })
    .click();
  await expect(page).toHaveURL(/login$/);
});

test("email limit removes old success feedback and explains next step", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("test@example.test");
  await page.getByRole("button", { name: "Gửi email khôi phục" }).click();
  await expect(
    page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn khôi phục."),
  ).toBeVisible();
  await page.route("**/auth/v1/recover*", (route) =>
    route.fulfill({
      status: 429,
      headers: {
        "X-Supabase-Api-Version": "2024-01-01",
        "Access-Control-Expose-Headers": "X-Supabase-Api-Version",
      },
      json: {
        code: "over_email_send_rate_limit",
        message: "Email rate limit exceeded",
      },
    }),
  );
  await page.getByRole("button", { name: "Gửi email khôi phục" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Đã đạt giới hạn gửi email.",
  );
  await expect(
    page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn khôi phục."),
  ).toHaveCount(0);
});
test("unauthenticated reset requires email link; invalid callback fails safely", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  await page.goto("/reset-password");
  await expect(
    page.getByRole("button", { name: "Lưu mật khẩu mới" }),
  ).toHaveCount(0);
  await page.goto("/auth/callback?error=access_denied");
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page.getByRole("link", { name: "Về đăng nhập" })).toBeVisible();
});
