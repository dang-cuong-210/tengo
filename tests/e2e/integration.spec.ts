import { test, expect } from "@playwright/test";
import { fixture, jaId, enId } from "./fixture";

for (const width of [390, 1440])
  test(`workspace actions navigate without switching workspace at ${width}px`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const state = await fixture(page);
    state.goals.find((goal) => goal.language_id === jaId)!.desired_retention =
      0.95;
    await page.goto("/dashboard");
    const selector = page.locator(
      width < 1024 ? ".mobile-header select" : ".sidebar select",
    );
    await expect(selector).toHaveValue(jaId);
    await selector.selectOption("__manage_languages");
    await expect(
      page.getByRole("heading", { name: "Ngôn ngữ của bạn", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).not.toBeVisible();
    // The page is already mounted: changing only its query must still open the form.
    await selector.selectOption("__add_language");
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).toBeVisible();
    await expect(selector).toHaveValue(jaId);
    expect(state.settings.active_language_id).toBe(jaId);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Hủy", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).not.toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).not.toBeVisible();
    await selector.selectOption("__add_language");
    await page.getByLabel("Mã ngôn ngữ").fill("fr");
    await page.getByLabel("Tên hiển thị", { exact: true }).fill("French");
    await page.getByLabel("Tên bản ngữ").fill("Français");
    await page
      .getByRole("button", { name: "Lưu thay đổi", exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: "French", exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).not.toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Workspace mới", exact: true }),
    ).not.toBeVisible();
    expect(state.settings.active_language_id).toBe(jaId);
    expect(
      state.goals.find(
        (goal) => goal.language_id !== jaId && goal.language_id !== enId,
      )?.desired_retention,
    ).toBe(0.9);
    const japanese = page.locator(".language-card").filter({
      has: page.getByRole("heading", { name: "Japanese", exact: true }),
    });
    await japanese
      .getByRole("button", { name: "Chỉnh sửa", exact: true })
      .click();
    await page.getByLabel("Phút học / ngày").fill("30");
    await page
      .getByRole("button", { name: "Lưu thay đổi", exact: true })
      .click();
    await expect
      .poll(
        () =>
          state.goals.find((goal) => goal.language_id === jaId)
            ?.daily_study_minutes,
      )
      .toBe(30);
    expect(
      state.goals.find((goal) => goal.language_id === jaId)?.desired_retention,
    ).toBe(0.95);
  });

test("PWA manifest and iOS standalone metadata survive integration", async ({
  page,
  request,
}) => {
  await page.goto("/login");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
    "href",
    "/manifest.webmanifest",
  );
  await expect(
    page.locator('meta[name="apple-mobile-web-app-capable"]'),
  ).toHaveAttribute("content", "yes");
  const response = await request.get("/manifest.webmanifest");
  expect(response.ok()).toBe(true);
  const manifest = await response.json();
  expect(manifest).toMatchObject({
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    short_name: "Tengo",
  });
});
