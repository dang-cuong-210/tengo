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
  await page.goto("/forgot-password");
  await page.getByLabel("Email", { exact: true }).fill("new@example.test");
  await page.getByRole("button", { name: "Gửi email khôi phục" }).click();
  await expect(
    page.getByText("Nếu email hợp lệ, bạn sẽ nhận được hướng dẫn khôi phục."),
  ).toBeVisible();
});
test("authenticated recovery callback routes to password reset and signs out", async ({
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
  await expect(page).toHaveURL(/dashboard$/);
  await page.goto("/settings");
  await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
  await expect(page).toHaveURL(/login$/);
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
