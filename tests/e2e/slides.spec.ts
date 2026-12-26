import { test, expect, type Locator } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";

// Synthetic touch events work in both Playwright engines; no data writes.
async function swipe(target: Locator, dx: number, dy = 0) {
  await target.evaluate((element, {dx,dy}) => {
    const touch = (x: number,y: number) => ({identifier:1,clientX:x,clientY:y,target:element});
    const start = touch(190,170), end = touch(190+dx,170+dy);
    for (const [type,touches,changed] of [
      ["touchstart",[start],[start]],["touchmove",[end],[end]],["touchend",[],[end]],
    ] as const) {
      const event = new Event(type,{bubbles:true,cancelable:true});
      Object.defineProperties(event,{touches:{value:touches},changedTouches:{value:changed}});
      element.dispatchEvent(event);
    }
  },{dx,dy});
}

test("mobile swipe follows list order, preserves vertical scrolling and back navigation", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const state = await organizationFixture(page);
  await page.goto("/library/category/vocabulary?sort=oldest");
  await page.locator(".knowledge-row").first().click();
  await expect(page.getByRole("heading",{name:"漢字 日本",exact:true})).toBeVisible();
  const nav = page.getByRole("navigation",{name:"Chuyển kiến thức"});
  await expect(nav).toContainText("1 / 3");
  await expect(nav.getByRole("button",{name:"Mục trước"})).toBeDisabled();
  await swipe(page.locator(".knowledge-swipe-area article"),-110,190);
  await expect(page.getByRole("heading",{name:"漢字 日本",exact:true})).toBeVisible();
  await swipe(page.locator(".knowledge-swipe-area article"),-110);
  await expect(page.getByRole("heading",{name:"中文 學",exact:true})).toBeVisible();
  await expect(nav).toContainText("2 / 3");
  await swipe(page.locator(".knowledge-swipe-area article"),110);
  await expect(page.getByRole("heading",{name:"漢字 日本",exact:true})).toBeVisible();
  await nav.getByRole("button",{name:"Mục tiếp theo"}).click();
  await expect(page.getByRole("heading",{name:"中文 學",exact:true})).toBeVisible();
  await nav.getByRole("button",{name:"Mục tiếp theo"}).click();
  await expect(page.getByRole("heading",{name:"English",exact:true})).toBeVisible();
  await expect(nav.getByRole("button",{name:"Mục tiếp theo"})).toBeDisabled();
  await expect(page.locator("body")).not.toContainText("Private workspace");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goBack();
  await expect(page).toHaveURL(/\/library\/category\/vocabulary\?sort=oldest/);
  expect(state.requests.every(req => req.method === "GET" || req.method === "HEAD")).toBe(true);
});

test("next slide crosses the loaded page boundary and stays in the active workspace", async ({page}) => {
  const state = await organizationFixture(page);
  for (let n=0;n<32;n++) state.tables.knowledge_items.push({
    ...state.first,id:crypto.randomUUID(),title:"Word "+n,normalized_title:"word "+n,
    created_at:new Date(Date.UTC(2026,11,10,0,n)).toISOString(),
  });
  await page.goto("/library/category/vocabulary?sort=oldest");
  await expect(page.locator(".knowledge-row")).toHaveCount(30);
  await page.locator(".knowledge-row").last().click();
  const nav = page.getByRole("navigation",{name:"Chuyển kiến thức"});
  await expect(nav).toContainText("30 / 30+");
  await nav.getByRole("button",{name:"Mục tiếp theo"}).click();
  await expect(page.getByRole("heading",{name:"Word 27",exact:true})).toBeVisible();
  await expect(nav).toContainText("31 / 35");
  await nav.getByRole("button",{name:"Mục trước"}).click();
  await expect(page.getByRole("heading",{name:"Word 26",exact:true})).toBeVisible();
  await page.getByRole("link",{name:"Quay lại kết quả"}).click();
  await expect(page).toHaveURL(/sort=oldest/);
  expect(state.requests.some(req=>req.url.searchParams.get("offset")==="30")).toBe(true);
});

test("filtered collection slides retain ordering and never cross the collection", async ({page}) => {
  const state = await organizationFixture(page);
  await page.goto("/library/collections/"+state.collection.id);
  await page.locator(".knowledge-row").first().click();
  const nav = page.getByRole("navigation",{name:"Chuyển kiến thức"});
  await expect(nav).toContainText("1 / 2");
  await nav.getByRole("button",{name:"Mục tiếp theo"}).click();
  await expect(page.getByRole("heading",{name:"中文 學",exact:true})).toBeVisible();
  await expect(nav.getByRole("button",{name:"Mục tiếp theo"})).toBeDisabled();
  await page.getByRole("link",{name:"Quay lại kết quả"}).click();
  await expect(page).toHaveURL(new RegExp("/library/collections/"+state.collection.id));
});
