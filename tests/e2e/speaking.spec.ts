import { expect, test } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId } from "./fixture";

test("speaking uses scoped library examples, favorites and no writes", async ({ page }) => {
  const setup = await organizationFixture(page);
  setup.first.attributes = { reading: "かんじ", examples: [{ text: "漢字を勉強する。", translation: "Học chữ Hán." }] };
  setup.first.favorite_at = "2026-12-10T00:00:00Z";
  setup.tables.knowledge_items[1].memorized_at = "2026-12-10T00:00:00Z";
  await page.goto(`/practice/speaking?language=${jaId}`);
  await expect(page.getByRole("heading", { name: "Luyện đọc & nói" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "English", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Tiếp", exact: true }).click();
  await expect(page.getByRole("heading", { name: "漢字 日本" })).toBeVisible();
  await page.getByRole("button", { name: "Xem nghĩa & cách đọc" }).click();
  await expect(page.getByText("かんじ", { exact: true })).toBeVisible();
  await page.getByLabel("Chỉ yêu thích").check();
  await expect(page.getByRole("heading", { name: "漢字 日本" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Tiếp", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Câu ví dụ", exact: true }).click();
  await expect(page.getByRole("heading", { name: "漢字を勉強する。" })).toBeVisible();
  await page.getByRole("button", { name: "Xem nghĩa & cách đọc" }).click();
  await expect(page.getByText("Học chữ Hán.", { exact: true })).toBeVisible();
  expect(setup.requests.filter(request => request.url.pathname.endsWith("/knowledge_items")).every(request => request.method === "GET" && request.url.searchParams.get("language_id") === `eq.${jaId}`)).toBe(true);
});

test("recording is user initiated, releases micro and clears when advancing", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", { configurable: true, value: {
      getUserMedia: async () => {
        document.documentElement.dataset.micStarted = "yes";
        return { getTracks: () => [{ stop: () => { document.documentElement.dataset.micStopped = "yes"; } }] };
      },
    } });
    Object.defineProperty(window, "MediaRecorder", { configurable: true, value: class {
      state = "inactive";
      mimeType = "audio/wav";
      onstop: (() => void) | null = null;
      ondataavailable: ((event: { data: Blob }) => void) | null = null;
      start() { this.state = "recording"; }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["test"], { type: this.mimeType }) });
        this.onstop?.();
      }
    } });
  });
  await organizationFixture(page);
  await page.goto("/practice/speaking");
  await expect(page.getByRole("button", { name: "Bắt đầu ghi âm" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-mic-started", "yes");
  await page.getByRole("button", { name: "Bắt đầu ghi âm" }).click();
  await expect(page.getByRole("button", { name: "Dừng ghi âm" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Nghe mẫu" })).toBeDisabled();
  await page.getByRole("button", { name: "Dừng ghi âm" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mic-stopped", "yes");
  await expect(page.locator('audio[aria-label="Nghe lại bản thu"]')).toBeVisible();
  await page.getByRole("button", { name: "Tiếp", exact: true }).click();
  await expect(page.locator("audio")).toHaveCount(0);
  await page.getByRole("button", { name: "Bắt đầu ghi âm" }).click();
  await expect(page.getByRole("button", { name: "Dừng ghi âm" })).toBeVisible();
  await page.locator("html").evaluate(el => { delete el.dataset.micStopped; });
  await page.getByRole("button", { name: "Tiếp", exact: true }).click();
  await expect(page.locator("html")).toHaveAttribute("data-mic-stopped", "yes");
  await expect(page.getByRole("button", { name: "Bắt đầu ghi âm" })).toBeVisible();
});
