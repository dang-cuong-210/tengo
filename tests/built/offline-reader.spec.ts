import { test, expect } from "@playwright/test";

test("offline reader caches only its public assets and reads a local JSON file without a network", async ({page, context}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/offline/index.html");
  await page.getByRole("button", {name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng", {timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const keys = await page.evaluate(async () => (await (await caches.open("tengo-offline-reader-v3")).keys()).map(req => new URL(req.url).pathname).sort());
  expect(keys).toEqual(["/offline/index.html","/offline/study.js","/offline/style.css"]);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole("heading", {name:"Ôn ngoại tuyến",exact:true})).toBeVisible();
    await expect(page.locator("#storage-status")).toHaveText("Chưa có bộ ôn đã lưu.");
    await expect(page.getByRole("button", {name:"Mở bộ đã lưu"})).toBeDisabled();
    const payload = {
      format:"tengo-knowledge-export", version:1,
      items:[
        {kind:"vocabulary",title:"<img src=x onerror=alert(1)>",meaning:"Văn bản",attributes:{reading:"test",note:"private note"},favorite:true},
        {kind:"grammar",title:"〜てある",meaning:"",attributes:{explanation:"Trạng thái sau hành động"}},
        {kind:"note",title:"Không ôn",meaning:"Ghi chú"},
      ],
    };
    await page.getByLabel("Chọn bản sao thư viện JSON").setInputFiles({
      name:"tengo-offline.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(payload)),
    });
    await expect(page.locator("#position")).toHaveText("1 / 2");
    await expect(page.locator("#title")).toHaveText(payload.items[0].title);
    await expect(page.locator("#card img")).toHaveCount(0);
    await expect(page.locator("#answer")).toBeHidden();
    await page.getByRole("button", {name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText("Văn bản");
    await page.getByRole("button", {name:"Tiếp →"}).click();
    await expect(page.locator("#title")).toHaveText("〜てある");
    await expect(page.locator("#answer")).toBeHidden();
    await page.getByRole("button", {name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText("Trạng thái sau hành động");
    const search = page.getByLabel("Tìm thẻ", {exact:true});
    const kind = page.getByLabel("Loại kiến thức", {exact:true});
    const direction = page.getByLabel("Chiều ôn", {exact:true});
    await search.fill("van ban");
    await expect(page.locator("#position")).toHaveText("1 / 1");
    await expect(page.locator("#title")).toHaveText(payload.items[0].title);
    await direction.selectOption("reverse");
    await expect(page.locator("#title")).toHaveText("Văn bản");
    await expect(page.locator("#answer")).toBeHidden();
    await page.getByRole("button", {name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText(payload.items[0].title);
    await kind.selectOption("grammar");
    await expect(page.locator("#filter-status")).toContainText("Không có thẻ khớp");
    await expect(page.locator("#reader")).toBeHidden();
    await search.fill("");
    await expect(page.locator("#title")).toHaveText("Trạng thái sau hành động");
    await direction.selectOption("forward");
    await expect(page.locator("#title")).toHaveText("〜てある");
    // A file is never saved implicitly. A deliberate save stores all cards, not the active filter.
    await expect(page.locator("#storage-status")).toHaveText("Chưa có bộ ôn đã lưu.");
    await expect(page.getByRole("button", {name:"Mở bộ đã lưu"})).toBeDisabled();
    await page.getByRole("button", {name:"Lưu toàn bộ bộ ôn hiện tại"}).click();
    await expect(page.locator("#storage-status")).toHaveText("Đã lưu 2 thẻ trên thiết bị.");
    const stored = await page.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open("tengo-offline-packs-v1", 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      try {
        return await new Promise<unknown>((resolve, reject) => {
          const req = db.transaction("packs", "readonly").objectStore("packs").get("current");
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      } finally { db.close(); }
    });
    expect(stored).toEqual({format:"tengo-knowledge-export",version:1,items:[
      {kind:"vocabulary",title:payload.items[0].title,meaning:"Văn bản",attributes:{reading:"test"}},
      {kind:"grammar",title:"〜てある",meaning:"Trạng thái sau hành động",attributes:{reading:""}},
    ]});
    await page.getByRole("button",{name:"Đóng bộ ôn"}).click();
    await expect(page.locator("#reader")).toBeHidden();
    await expect(page.locator("#title")).toHaveText("");
    await page.reload();
    await expect(page.locator("#storage-status")).toHaveText("Có một bộ ôn đã lưu trên thiết bị.");
    await expect(page.locator("#reader")).toBeHidden();
    await page.getByRole("button", {name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#position")).toHaveText("1 / 2");
    await expect(page.locator("#title")).toHaveText(payload.items[0].title);
    await page.getByRole("button", {name:"Xóa bộ đã lưu"}).click();
    await expect(page.locator("#storage-status")).toContainText("Đã xóa bộ ôn đã lưu");
    await expect(page.getByRole("button", {name:"Mở bộ đã lưu"})).toBeDisabled();
    await page.reload();
    await expect(page.locator("#storage-status")).toHaveText("Chưa có bộ ôn đã lưu.");
    await expect(page.locator("#reader")).toBeHidden();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => localStorage.length)).toBe(0);
  } finally { await context.setOffline(false); }
});
