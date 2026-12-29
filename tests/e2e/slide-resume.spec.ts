import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { uid, jaId, enId } from "./fixture";

test("resume a vocabulary slide beyond the first page after a full reload", async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const state = await organizationFixture(page);
  const first = state.first;
  const favoriteAt = "2026-12-20T00:00:00Z";
  for (const item of state.tables.knowledge_items) {
    if (item.language_id === jaId) item.favorite_at = favoriteAt;
  }
  const extra = Array.from({length:32}, (_, i) => ({
    ...first, id: crypto.randomUUID(), title: "Resume " + i, normalized_title: "resume " + i,
    favorite_at: favoriteAt, created_at: new Date(Date.UTC(2026, 11, 4, 0, 0, i)).toISOString(),
    attributes: {reading: "Resume " + i},
  }));
  state.tables.knowledge_items.push(...extra);
  const last = extra[31], previous = extra[30];
  const listUrl = "/library/category/vocabulary?favorite=1&sort=oldest";
  await page.goto(listUrl);
  const result = page.getByRole("region", {name: "Danh sách kiến thức"});
  await result.getByRole("button", {name: "Xem thêm", exact:true}).click();
  await page.locator(`a.knowledge-row[href="/library/items/${last.id}"]`).click();
  await expect(page.getByRole("heading", {name: last.title, exact:true})).toBeVisible();
  const nav = page.getByRole("navigation", {name:"Chuyển kiến thức"});
  await expect(nav.getByText("35 / 35", {exact:true})).toBeVisible();
  const key = "tengo.library-slide.v1:" + uid + ":" + jaId;
  await expect.poll(() => page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "{}").itemId, key)).toBe(last.id);
  expect(await page.evaluate(key => localStorage.getItem(key), "tengo.library-slide.v1:" + uid + ":" + enId)).toBeNull();

  // A full navigation clears the in-memory query cache.
  await page.goto("/library");
  const resume = page.getByRole("region", {name:"Vị trí đọc gần nhất"});
  await expect(resume.getByText(last.title, {exact:true})).toBeVisible();
  await resume.getByRole("link", {name:"Tiếp tục", exact:true}).click();
  await expect(page.getByRole("heading", {name:last.title, exact:true})).toBeVisible();
  await expect(nav.getByRole("button", {name:"Mục trước"})).toBeDisabled();
  await nav.getByRole("button", {name:"Tìm vị trí trong danh sách"}).click();
  await expect(nav.getByText("35 / 35", {exact:true})).toBeVisible();
  await nav.getByRole("button", {name:"Mục trước"}).click();
  await expect(page.getByRole("heading", {name:previous.title, exact:true})).toBeVisible();
  await expect(nav.getByText("34 / 35", {exact:true})).toBeVisible();
  await page.getByRole("link", {name:"Quay lại kết quả", exact:true}).click();
  await expect(page).toHaveURL(/\/library\/category\/vocabulary\?favorite=1&sort=oldest$/);

  await page.goto("/library");
  await expect(resume.getByText(previous.title, {exact:true})).toBeVisible();
  await resume.getByRole("button", {name:"Bỏ vị trí đã lưu"}).click();
  await expect(resume).toHaveCount(0);
  expect(await page.evaluate(key => localStorage.getItem(key), key)).toBeNull();
  await page.reload();
  await expect(page.getByRole("heading", {name:"Thư viện", exact:true})).toBeVisible();
  await expect(resume).toHaveCount(0);
  expect(state.requests.every(request => request.method === "GET" || request.method === "HEAD")).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
