import { test, expect, type Page } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";

async function tapExport(page: Page, name: string) {
  const region = page.getByRole("region", {name: "Thiết lập xuất thư viện"});
  const button = region.getByRole("button", {name, exact:true});
  await expect(button).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  await button.evaluate(node => node.scrollIntoView({block:"center", inline:"nearest"}));
  await expect.poll(() => button.evaluate(node => {
    const nav = document.querySelector(".bottom-nav");
    const bottom = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().top : innerHeight;
    const rect = node.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= bottom;
  })).toBe(true);
  await button.click();
}

test("backup status records only a complete JSON download, not preparation or partial exports", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const fixture = await organizationFixture(page);
  await page.goto("/library/export");
  await page.getByLabel("Loại kiến thức").selectOption("vocabulary");
  await tapExport(page, "Chuẩn bị tệp");
  await expect(page.getByRole("region", {name:"Thiết lập xuất thư viện"}).getByRole("status")).toContainText("3 mục");
  const partial = page.waitForEvent("download");
  await tapExport(page, "Tải tệp");
  await partial;
  await page.goto("/settings");
  const backup = page.getByRole("region", {name:"Sao lưu dữ liệu"});
  await expect(backup.locator("dd")).toHaveText(["Chưa ghi nhận","Chưa ghi nhận"]);
  await page.goto("/library/export");
  await tapExport(page, "Chuẩn bị tệp");
  await expect(page.getByRole("region", {name:"Thiết lập xuất thư viện"}).getByRole("status")).toContainText("3 mục");
  await page.goto("/settings");
  await expect(backup.locator("dd")).toHaveText(["Chưa ghi nhận","Chưa ghi nhận"]);
  await page.goto("/library/export");
  await tapExport(page, "Chuẩn bị tệp");
  const full = page.waitForEvent("download");
  await tapExport(page, "Tải tệp");
  await full;
  await page.goto("/settings");
  await expect(backup.locator("dd")).toHaveCount(2);
  await expect(backup.locator("dd").nth(0)).not.toHaveText("Chưa ghi nhận");
  await expect(backup.locator("dd").nth(1)).toHaveText("Chưa ghi nhận");
  await expect(backup.getByRole("link", {name:"Khôi phục thư viện JSON"})).toHaveAttribute("href","/library/restore");
  expect(fixture.requests.every(req => ["GET","HEAD"].includes(req.method))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
