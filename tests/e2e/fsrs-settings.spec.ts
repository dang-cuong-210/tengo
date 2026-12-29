import { test, expect } from "@playwright/test";
import { fixture, jaId, enId } from "./fixture";

test("FSRS retention is editable per language from settings and persists after reload", async ({page}) => {
  const {goals} = await fixture(page);
  await page.goto("/settings");
  const fsrs = page.getByRole("region", {name:"Tùy chỉnh FSRS"});
  await expect(fsrs).toContainText(/90\s*%/);
  await fsrs.getByRole("link", {name:"Điều chỉnh mức ghi nhớ"}).click();
  await expect(page).toHaveURL(/\/settings\/languages\?edit=/);
  const field = page.getByLabel("Mục tiêu ghi nhớ FSRS (%)", {exact:true});
  await expect(field).toHaveValue("90");
  await field.fill("100");
  expect(await field.evaluate(node => (node as HTMLInputElement).validity.rangeOverflow)).toBe(true);
  await field.fill("95");
  await page.getByRole("button", {name:"Lưu thay đổi", exact:true}).click();
  await expect(field).toHaveCount(0);
  expect(goals.find(goal => goal.language_id === jaId)?.desired_retention).toBe(0.95);
  expect(goals.find(goal => goal.language_id === enId)?.desired_retention).toBe(0.9);
  expect(goals.find(goal => goal.language_id === jaId)?.daily_review_goal).toBe(20);
  await page.goto("/settings");
  await expect(fsrs).toContainText(/95\s*%/);
  await page.reload();
  await expect(fsrs).toContainText(/95\s*%/);
  await fsrs.getByRole("link", {name:"Điều chỉnh mức ghi nhớ"}).click();
  await expect(field).toHaveValue("95");
  await page.getByRole("button", {name:"Hủy", exact:true}).click();
  await expect(field).toHaveCount(0);
});
