import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { fixture, uid, jaId } from "./fixture";

test("daily reminder downloads an importable calendar event without account identifiers", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  await fixture(page);
  await page.goto("/settings");
  const reminder = page.getByRole("region", {name:"Nhắc học qua lịch"});
  const button = reminder.getByRole("button", {name:"Tải tệp nhắc học"});
  await expect(reminder.getByLabel("Giờ nhắc mỗi ngày")).toHaveValue("20:00");
  await reminder.getByLabel("Giờ nhắc mỗi ngày").fill("07:30");
  await reminder.getByLabel("Thời lượng học (phút)").fill("0");
  await expect(button).toBeDisabled();
  await reminder.getByLabel("Thời lượng học (phút)").fill("25");
  await page.evaluate(async () => { await document.fonts.ready; });
  await button.evaluate(node => node.scrollIntoView({block:"center",inline:"nearest"}));
  await expect.poll(() => button.evaluate(node => {
    const nav = document.querySelector(".bottom-nav");
    const bottom = nav && getComputedStyle(nav).display !== "none" ? nav.getBoundingClientRect().top : innerHeight;
    const area = node.getBoundingClientRect();
    return area.top >= 0 && area.bottom <= bottom;
  })).toBe(true);
  const pending = page.waitForEvent("download");
  await button.click();
  const download = await pending;
  expect(download.suggestedFilename()).toBe("tengo-nhac-hoc.ics");
  const text = await readFile(await download.path(), "utf8");
  expect(text).toMatch(/DTSTART:\d{8}T073000/);
  expect(text).toContain("DURATION:PT25M");
  expect(text).toContain("RRULE:FREQ=DAILY");
  expect(text).toContain("BEGIN:VALARM");
  expect(text).not.toContain(uid);
  expect(text).not.toContain(jaId);
  await expect(reminder.getByRole("status")).toContainText("Đã yêu cầu tải");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
