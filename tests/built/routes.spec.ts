import { test, expect } from "@playwright/test";
import { fixture } from "../e2e/fixture";
import { editorFixture } from "../e2e/editorFixture";
test("cold built login defers routes; navigation and deep-link reload load real chunks", async ({
  page,
}) => {
  await fixture(page, { signedIn: false });
  const scripts: string[] = [];
  const crashes: string[] = [];
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.endsWith(".js")) scripts.push(r.url());
  });
  page.on("pageerror", (error) => crashes.push(error.message));
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Chào mừng trở lại" }),
  ).toBeVisible();
  expect(scripts.some((x) => x.includes("/AuthPage-"))).toBe(true);
  expect(
    scripts.some((x) => /\/(Dashboard|LanguagesPage|KnowledgeEditor)-/.test(x)),
  ).toBe(false);
  await page.getByLabel("Email", { exact: true }).fill("test@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-only-password");
  await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: /Xin chào, Mai/ }),
  ).toBeVisible();
  expect(scripts.some((x) => x.includes("/Dashboard-"))).toBe(true);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page
    .getByRole("link", { name: "Ngôn ngữ & mục tiêu", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Ngôn ngữ của bạn", exact: true }),
  ).toBeVisible();
  expect(scripts.some((x) => x.includes("/LanguagesPage-"))).toBe(true);
  await page.reload();
  await expect(
    page.getByRole("heading", { name: "Ngôn ngữ của bạn", exact: true }),
  ).toBeVisible();
  expect(crashes).toEqual([]);
});
test("failed editor chunk has a reload path and preserves the local draft", async ({
  page,
  browser,
  baseURL,
}) => {
  await editorFixture(page);
  page.on("dialog", (dialog) => void dialog.accept());
  await page.goto("/library/new");
  await page
    .getByRole("textbox", { name: "Tiêu đề", exact: true })
    .fill("日本 中文 English");
  await page
    .getByRole("textbox", { name: "Nghĩa", exact: true })
    .fill("Bản nhập cần được giữ");
  await expect(page.getByRole("status")).toContainText("Đã lưu bản nháp");
  // WebKit may reuse the previously loaded module despite request interception.
  // Preserve the fixture's real UI-created storage in an otherwise cold context,
  // and assert that fault injection actually happened before checking recovery.
  const context = await browser.newContext({
    baseURL,
    storageState: await page.context().storageState(),
  });
  try {
    const cold = await context.newPage();
    await editorFixture(cold);
    let failures = 0;
    await cold.route("**/assets/KnowledgeEditor-*.js", async (route) => {
      failures++;
      await route.fulfill({
        status: 503,
        contentType: "text/javascript",
        body: "",
      });
    });
    await cold.goto("/library/new");
    await expect.poll(() => failures).toBeGreaterThan(0);
    await expect(
      cold.getByRole("heading", { name: "Đã xảy ra lỗi", exact: true }),
    ).toBeVisible();
    await cold.unroute("**/assets/KnowledgeEditor-*.js");
    await cold.getByRole("button", { name: "Tải lại", exact: true }).click();
    await cold
      .getByRole("button", { name: "Khôi phục bản nháp", exact: true })
      .click();
    await expect(
      cold.getByRole("textbox", { name: "Tiêu đề", exact: true }),
    ).toHaveValue("日本 中文 English");
    await expect(
      cold.getByRole("textbox", { name: "Nghĩa", exact: true }),
    ).toHaveValue("Bản nhập cần được giữ");
  } finally {
    await context.close();
  }
});
