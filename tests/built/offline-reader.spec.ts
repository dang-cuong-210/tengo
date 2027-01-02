import { test, expect } from "@playwright/test";

test("offline reader caches only its public assets and reads a local JSON file without a network", async ({page, context}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/offline/index.html");
  await page.getByRole("button", {name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng", {timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  const keys = await page.evaluate(async () => (await (await caches.open("tengo-offline-reader-v11")).keys()).map(req => new URL(req.url).pathname).sort());
  expect(keys).toEqual(["/offline/index.html","/offline/manifest.webmanifest","/offline/pack-store.js","/offline/study.js","/offline/style.css","/tengo-apple-touch.png","/tengo-icon-192.png","/tengo-icon-512.png"]);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.getByRole("heading", {name:"Ôn ngoại tuyến",exact:true})).toBeVisible();
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href","/offline/manifest.webmanifest");
    const manifest = await page.evaluate(async () => (await fetch("/offline/manifest.webmanifest")).json());
    expect(manifest).toMatchObject({id:"/offline/index.html",start_url:"/offline/index.html",scope:"/offline/",display:"standalone",short_name:"Tengo Offline"});
    await expect(page.locator("#ready-indicator")).toHaveText("Giao diện sẵn sàng ngoại tuyến");
    const guide = page.getByText("Thêm Tengo Offline vào màn hình chính",{exact:true});
    await guide.click();
    await expect(page.locator("#install-guide")).toHaveJSProperty("open",true);
    await expect(page.locator("#install-guide")).toContainText("Giữ JSON gốc");
    await guide.click();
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
    await expect(page.locator("#progress")).toHaveJSProperty("value",1);
    await expect(page.locator("#progress")).toHaveJSProperty("max",2);
    expect(await page.evaluate(() => {
      const card = document.getElementById("card")!.getBoundingClientRect();
      const management = document.getElementById("management")!.getBoundingClientRect();
      return card.top < innerHeight && card.top < management.top && document.documentElement.scrollWidth <= innerWidth;
    })).toBe(true);
    await expect(page.locator("#answer")).toBeHidden();
    await page.getByRole("button", {name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText("Văn bản");
    await page.getByRole("button", {name:"Tiếp →"}).click();
    await expect(page.locator("#title")).toHaveText("〜てある");
    await expect(page.locator("#answer")).toBeHidden();
    await page.getByRole("button", {name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText("Trạng thái sau hành động");
    const search = page.getByLabel("Tìm thẻ", {exact:true});
    const kind = page.getByRole("combobox", {name:"Loại kiến thức",exact:true});
    const direction = page.getByRole("combobox", {name:"Chiều ôn",exact:true});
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
    expect(stored).toEqual({format:"tengo-knowledge-export",version:1,offlineRevision:expect.any(String),items:[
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
    await expect(page.locator("#position")).toHaveText("2 / 2");
    await expect(page.locator("#title")).toHaveText("〜てある");
    await expect(page.locator("#management")).toBeHidden();
    const manage = page.getByRole("button",{name:"Quản lý bộ ôn",exact:true});
    await expect(manage).toHaveAttribute("aria-expanded","false");
    await manage.click();
    await expect(page.locator("#management")).toBeVisible();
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

test("prepare a minimal review pack from an online page, then open it offline without a file", async ({page, context}) => {
  // This page is deliberately outside the worker's /offline/ scope, as Library Export is.
  await page.route("**/offline-direct-test", route => route.fulfill({
    contentType:"text/html", body:"<!doctype html><title>Online export</title>",
  }));
  await page.goto("/offline-direct-test");
  const result = await page.evaluate(async () => {
    const path = "/offline/pack-store.js";
    const offline = await import(path);
    const text = JSON.stringify({
      format:"tengo-knowledge-export",version:1,
      items:[
        {kind:"vocabulary",title:"大切",meaning:"Quan trọng",notes:"must not be persisted",attributes:{reading:"たいせつ",examples:[{text:"example"}]}},
        {kind:"note",title:"Private note",meaning:"must not be persisted"},
      ],
    });
    const count = await offline.savePreparedPack(text);
    const before = await offline.loadSavedPack();
    let rejected = false;
    try { await offline.savePreparedPack(JSON.stringify({format:"tengo-knowledge-export",version:1,items:[]})); }
    catch { rejected = true; }
    const after = await offline.loadSavedPack();
    await offline.prepareReader();
    return {count, before, after, rejected, ready:await offline.cacheReady(), controlled:!!navigator.serviceWorker.controller};
  });
  expect(result).toEqual({count:1,
    before:{format:"tengo-knowledge-export",version:1,items:[{kind:"vocabulary",title:"大切",meaning:"Quan trọng",attributes:{reading:"たいせつ"}}]},
    after:{format:"tengo-knowledge-export",version:1,items:[{kind:"vocabulary",title:"大切",meaning:"Quan trọng",attributes:{reading:"たいせつ"}}]},
    rejected:true,ready:true,controlled:false,
  });
  await context.setOffline(true);
  try {
    await page.goto("/offline/index.html");
    await expect(page.locator("#storage-status")).toHaveText("Có một bộ ôn đã lưu trên thiết bị.");
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#title")).toHaveText("大切");
    await expect(page.locator("#position")).toHaveText("1 / 1");
    await page.getByRole("button",{name:"Hiện đáp án"}).click();
    await expect(page.locator("#meaning")).toHaveText("Quan trọng");
    await expect(page.locator("#reading")).toHaveText("たいせつ");
  } finally { await context.setOffline(false); }
});

test("mark difficult cards, combine filters, and persist marks only for saved packs", async ({page, context}) => {
  await page.setViewportSize({width:320,height:700});
  await page.goto("/offline/index.html");
  await page.getByRole("button",{name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng",{timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    const payload = {format:"tengo-knowledge-export",version:1,items:[
      {kind:"vocabulary",title:"便利",meaning:"Tiện lợi"},
      {kind:"grammar",title:"〜てある",meaning:"Trạng thái"},
      {kind:"vocabulary",title:"大切",meaning:"Quan trọng"},
    ]};
    const upload = () => page.getByLabel("Chọn bản sao thư viện JSON").setInputFiles({
      name:"review.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(payload)),
    });
    await upload();
    const mark = page.getByRole("button",{name:"Đánh dấu khó",exact:true});
    const only = page.locator("#hard-only");
    const next = page.getByRole("button",{name:"Tiếp →"});
    await expect(only).toBeDisabled();
    await mark.click();
    await expect(mark).toHaveAttribute("aria-pressed","true");
    await expect(only).toHaveText("Chỉ ôn thẻ khó (1)");
    await next.click();
    await expect(mark).toHaveAttribute("aria-pressed","false");
    await next.click();
    await mark.click();
    await expect(only).toHaveText("Chỉ ôn thẻ khó (2)");
    await only.click();
    await expect(only).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#position")).toHaveText("2 / 2");
    const search = page.getByLabel("Tìm thẻ",{exact:true});
    await search.fill("tien loi");
    await expect(page.locator("#title")).toHaveText("便利");
    await expect(page.locator("#position")).toHaveText("1 / 1");
    const kind = page.getByRole("combobox",{name:"Loại kiến thức",exact:true});
    await kind.selectOption("grammar");
    await expect(page.locator("#reader")).toBeHidden();
    await kind.selectOption("all");
    await search.fill("");
    await expect(page.locator("#position")).toHaveText("1 / 2");
    await mark.click();
    await expect(page.locator("#title")).toHaveText("大切");
    await expect(only).toHaveText("Chỉ ôn thẻ khó (1)");
    await mark.click();
    await expect(page.locator("#reader")).toBeHidden();
    await expect(only).toBeEnabled();
    await expect(only).toBeFocused();
    await only.click();
    await expect(page.locator("#position")).toHaveText("1 / 3");
    await expect(only).toBeDisabled();
    await mark.click();
    await page.getByRole("button",{name:"Lưu toàn bộ bộ ôn hiện tại"}).click();
    await expect(page.locator("#storage-status")).toHaveText("Đã lưu 3 thẻ trên thiết bị.");
    await page.reload();
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#position")).toHaveText("1 / 3");
    await expect(only).toHaveText("Chỉ ôn thẻ khó (1)");
    await expect(only).toBeEnabled();
    await expect(mark).toHaveAttribute("aria-pressed","true");
    await only.click();
    await expect(page.locator("#position")).toHaveText("1 / 1");
    await mark.click();
    await expect(page.locator("#reader")).toBeHidden();
    await expect(page.locator("#resume-status")).toHaveText("Đã lưu vị trí và thẻ khó trên thiết bị.");
    await page.reload();
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(only).toHaveText("Chỉ ôn thẻ khó (0)");
    await expect(only).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await context.setOffline(false); }
});

test("saved offline reader resumes the original card and direction, and restarts on demand", async ({page, context}) => {
  await page.setViewportSize({width:390,height:844});
  await page.goto("/offline/index.html");
  await page.getByRole("button",{name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng",{timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    const payload = {format:"tengo-knowledge-export",version:1,items:[
      {kind:"vocabulary",title:"便利",meaning:"Tiện lợi"},
      {kind:"grammar",title:"〜てある",meaning:"Trạng thái"},
      {kind:"vocabulary",title:"大切",meaning:"Quan trọng"},
    ]};
    await page.getByLabel("Chọn bản sao thư viện JSON").setInputFiles({
      name:"resume.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(payload)),
    });
    await expect(page.locator("#position")).toHaveText("1 / 3");
    await page.getByRole("button",{name:"Lưu toàn bộ bộ ôn hiện tại"}).click();
    await expect(page.locator("#storage-status")).toHaveText("Đã lưu 3 thẻ trên thiết bị.");
    const search = page.getByLabel("Tìm thẻ",{exact:true});
    const direction = page.getByRole("combobox",{name:"Chiều ôn",exact:true});
    await search.fill("quan trong");
    await direction.selectOption("reverse");
    await expect(page.locator("#position")).toHaveText("1 / 1");
    await page.getByRole("button",{name:"Đánh dấu khó",exact:true}).click();
    await page.getByRole("button",{name:"Hiện đáp án"}).click();
    await expect(page.locator("#resume-status")).toHaveText("Đã lưu vị trí và thẻ khó trên thiết bị.");
    await page.reload();
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#position")).toHaveText("3 / 3");
    await expect(page.locator("#title")).toHaveText("Quan trọng");
    await expect(direction).toHaveValue("reverse");
    await expect(search).toBeEmpty();
    await expect(page.locator("#answer")).toBeHidden();
    await expect(page.getByRole("button",{name:"Đánh dấu khó",exact:true})).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#resume-status")).toHaveText("Đã khôi phục vị trí 3 / 3 · 1 thẻ khó.");
    await page.getByRole("button",{name:"Ôn từ đầu"}).click();
    await expect(page.locator("#position")).toHaveText("1 / 3");
    await expect(page.locator("#title")).toHaveText("Tiện lợi");
    await expect(page.locator("#resume-status")).toHaveText("Đã lưu vị trí và thẻ khó trên thiết bị.");
    await page.getByRole("button",{name:"Đóng bộ ôn"}).click();
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#position")).toHaveText("1 / 3");
    await expect(direction).toHaveValue("reverse");
  } finally { await context.setOffline(false); }
});

test("checkpoint revision prevents stale writes after replacement or deletion and upgrades a legacy pack", async ({page}) => {
  await page.goto("/offline/index.html");
  const result = await page.evaluate(async () => {
    const path = "/offline/pack-store.js";
    const offline = await import(path);
    const pack = (titles: string[]) => ({format:"tengo-knowledge-export",version:1,
      items:titles.map(title=>({kind:"vocabulary",title,meaning:"Nghĩa"}))});
    await offline.savePreparedPack(JSON.stringify(pack(["A","B"])));
    const first = await offline.loadSavedStudy();
    await offline.saveStudyCheckpoint(first.revision,{cardIndex:1,direction:"reverse"});
    const resumed = await offline.loadSavedStudy();
    await offline.savePreparedPack(JSON.stringify(pack(["C","D"])));
    const staleReplacement = await offline.saveStudyCheckpoint(first.revision,{cardIndex:1,direction:"reverse"});
    const replacement = await offline.loadSavedStudy();
    await offline.deleteSavedPack();
    const staleDeletion = await offline.saveStudyCheckpoint(replacement.revision,{cardIndex:1,direction:"reverse"});
    const missing = await offline.loadSavedStudy();
    // Simulate a v6 pack, with a stale state left by an older reader.
    const db = await new Promise<IDBDatabase>((resolve,reject) => {
      const req = indexedDB.open("tengo-offline-packs-v1",1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx = db.transaction("packs","readwrite");
        tx.objectStore("packs").put(pack(["E","F"]),"current");
        tx.objectStore("packs").put({revision:"old",count:2,cardIndex:1,direction:"reverse"},"study-state");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
    const migrated = await offline.loadSavedStudy();
    const persisted = await offline.loadSavedStudy();
    return {resumed:resumed.checkpoint,staleReplacement,afterReplacement:replacement.checkpoint,
      staleDeletion,missing,legacy:migrated.checkpoint,legacyTitle:migrated.pack.items[0].title,
      stableLegacyRevision:migrated.revision===persisted.revision};
  });
  expect(result).toEqual({resumed:{cardIndex:1,direction:"reverse"},staleReplacement:false,
    afterReplacement:{cardIndex:0,direction:"forward"},staleDeletion:false,missing:null,
    legacy:{cardIndex:0,direction:"forward"},legacyTitle:"E",stableLegacyRevision:true});
});


test("difficult marks merge without being overwritten by navigation and reset on pack replacement", async ({page}) => {
  await page.goto("/offline/index.html");
  const result = await page.evaluate(async () => {
    const path = "/offline/pack-store.js";
    const offline = await import(path);
    const pack = (titles: string[]) => ({format:"tengo-knowledge-export",version:1,
      items:titles.map(title=>({kind:"vocabulary",title,meaning:"Nghĩa"}))});
    const cards = offline.readCards(pack(["A","B","C"]));
    const {revision} = await offline.saveStudyPack(cards,{cardIndex:1,direction:"forward"},[1,1,-1,8]);
    const initial = await offline.loadSavedStudy();
    await offline.saveStudyCheckpoint(revision,{cardIndex:0,direction:"reverse"},[{cardIndex:0,difficult:true}]);
    // A position-only write (including a still-open older reader) preserves the mark list.
    await offline.saveStudyCheckpoint(revision,{cardIndex:2,direction:"forward"});
    const merged = await offline.loadSavedStudy();
    await offline.saveStudyCheckpoint(revision,{cardIndex:0,direction:"forward"},[
      {cardIndex:1,difficult:false},{cardIndex:99,difficult:true},{cardIndex:0,difficult:false},
    ]);
    const removed = await offline.loadSavedStudy();
    await offline.saveStudyCheckpoint(revision,{cardIndex:1,direction:"forward"},[{cardIndex:1,difficult:true}]);
    await offline.savePreparedPack(JSON.stringify(pack(["D","E","F"])));
    const stale = await offline.saveStudyCheckpoint(revision,{cardIndex:2,direction:"reverse"},[{cardIndex:2,difficult:true}]);
    const replaced = await offline.loadSavedStudy();
    await offline.deleteSavedPack();
    const missing = await offline.loadSavedStudy();
    return {initial:initial.hardIndexes,merged:merged.hardIndexes,removed:removed.hardIndexes,
      stale,replaced:replaced.hardIndexes,missing};
  });
  expect(result).toEqual({initial:[1],merged:[0,1],removed:[],stale:false,replaced:[],missing:null});
});

test("shuffle produces a stable permutation and session ratings count each revealed card once", async ({page, context}) => {
  await page.setViewportSize({width:320,height:700});
  await page.goto("/offline/index.html");
  await page.getByRole("button",{name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng",{timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    const items = [
      {kind:"vocabulary",title:"便利",meaning:"Tiện lợi"},
      {kind:"grammar",title:"〜てある",meaning:"Trạng thái"},
      {kind:"vocabulary",title:"大切",meaning:"Quan trọng"},
      {kind:"kanji",title:"本",meaning:"Sách"},
    ];
    await page.getByLabel("Chọn bản sao thư viện JSON").setInputFiles({
      name:"shuffle.json",mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify({format:"tengo-knowledge-export",version:1,items})),
    });
    await expect(page.locator("#position")).toHaveText("1 / 4");
    const title = page.locator("#title");
    const shuffle = page.getByRole("button",{name:"Trộn thẻ",exact:true});
    const remember = page.getByRole("button",{name:"Nhớ",exact:true});
    const review = page.getByRole("button",{name:"Chưa nhớ",exact:true});
    const reveal = page.locator("#reveal"), next = page.locator("#next"), prev = page.locator("#prev");
    await expect(page.locator("#rate-card")).toBeHidden();
    await expect(page.locator("#seen-count")).toHaveText("0");
    await reveal.click();
    await expect(page.locator("#rate-card")).toBeVisible();
    await review.click();
    await expect(review).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#review-count")).toHaveText("1");
    await remember.click();
    await expect(remember).toHaveAttribute("aria-pressed","true");
    await expect(review).toHaveAttribute("aria-pressed","false");
    await expect(page.locator("#remembered-count")).toHaveText("1");
    await expect(page.locator("#review-count")).toHaveText("0");
    await reveal.click();
    await reveal.click();
    await expect(page.locator("#seen-count")).toHaveText("1");
    await expect(page.locator("#hard-only")).toHaveText("Chỉ ôn thẻ khó (0)");
    await page.getByRole("button",{name:"Đánh dấu khó",exact:true}).click();
    await next.click();
    await expect(page.locator("#rate-card")).toBeHidden();
    await reveal.click();
    await review.click();
    await expect(page.locator("#seen-count")).toHaveText("2");
    await expect(page.locator("#remembered-count")).toHaveText("1");
    await expect(page.locator("#review-count")).toHaveText("1");
    await shuffle.click();
    await expect(shuffle).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#position")).toHaveText("1 / 4");
    const order = [];
    for(let i=0;i<items.length;i++){
      order.push(await title.innerText());
      if(i+1<items.length) await next.click();
    }
    expect([...order].sort()).toEqual(items.map(item=>item.title).sort());
    expect(order).not.toEqual(items.map(item=>item.title));
    await expect(next).toBeDisabled();
    const kind = page.getByRole("combobox",{name:"Loại kiến thức",exact:true});
    await kind.selectOption("vocabulary");
    if(await prev.isEnabled()) await prev.click();
    const vocabularyOrder = order.filter(value=>value==="便利" || value==="大切");
    await expect(title).toHaveText(vocabularyOrder[0]);
    await next.click();
    await expect(title).toHaveText(vocabularyOrder[1]);
    await expect(page.locator("#seen-count")).toHaveText("2");
    await kind.selectOption("all");
    await shuffle.click();
    await expect(shuffle).toHaveAttribute("aria-pressed","false");
    await expect(title).toHaveText("便利");
    await expect(page.locator("#position")).toHaveText("1 / 4");
    await shuffle.click();
    await page.getByRole("button",{name:"Ôn từ đầu"}).click();
    await expect(shuffle).toHaveAttribute("aria-pressed","true");
    await expect(page.locator("#seen-count")).toHaveText("0");
    await expect(page.locator("#remembered-count")).toHaveText("0");
    await expect(page.locator("#review-count")).toHaveText("0");
    await expect(page.locator("#hard-only")).toHaveText("Chỉ ôn thẻ khó (1)");
    await next.click();
    const selected = await title.innerText();
    await reveal.click();
    await review.click();
    await page.getByRole("button",{name:"Lưu toàn bộ bộ ôn hiện tại"}).click();
    await expect(page.locator("#resume-status")).toHaveText("Đã lưu vị trí và thẻ khó trên thiết bị.");
    await page.reload();
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(title).toHaveText(selected);
    await expect(page.locator("#position")).toHaveText((items.findIndex(item=>item.title===selected)+1)+" / 4");
    await expect(shuffle).toHaveAttribute("aria-pressed","false");
    await expect(page.locator("#seen-count")).toHaveText("0");
    await expect(page.locator("#review-count")).toHaveText("0");
    await expect(page.locator("#hard-only")).toHaveText("Chỉ ôn thẻ khó (1)");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await context.setOffline(false); }
});

test("save and update session history offline, group by day, and clear history independently", async ({page, context}) => {
  await page.setViewportSize({width:320,height:700});
  await page.goto("/offline/index.html");
  await page.getByRole("button",{name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng",{timeout:20000});
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await context.setOffline(true);
  try {
    const items = [
      {kind:"vocabulary",title:"便利",meaning:"Tiện lợi"},
      {kind:"grammar",title:"〜てある",meaning:"Trạng thái"},
    ];
    await page.getByLabel("Chọn bản sao thư viện JSON").setInputFiles({
      name:"history.json",mimeType:"application/json",
      buffer:Buffer.from(JSON.stringify({format:"tengo-knowledge-export",version:1,items})),
    });
    await expect(page.locator("#position")).toHaveText("1 / 2");
    await expect(page.locator("#history-status")).toHaveText("Chưa có phiên ôn đã lưu.");
    await expect(page.locator("#save-session")).toBeDisabled();
    await page.locator("#reveal").click();
    await page.locator("#rate-review").click();
    await expect(page.locator("#history-status")).toHaveText("Chưa có phiên ôn đã lưu.");
    await page.locator("#save-session").click();
    await expect(page.locator("#session-save-status")).toHaveText("Đã lưu kết quả phiên.");
    await expect(page.locator("#history-status")).toHaveText("Đã lưu 1 phiên ôn trên thiết bị.");
    await expect(page.locator("#save-session")).toBeDisabled();
    await page.locator("#rate-remembered").click();
    await expect(page.locator("#save-session")).toHaveText("Cập nhật kết quả phiên");
    await page.locator("#save-session").click();
    await expect(page.locator("#session-save-status")).toHaveText("Đã lưu kết quả phiên.");
    await expect(page.locator("#history-status")).toHaveText("Đã lưu 1 phiên ôn trên thiết bị.");
    await page.locator("#history-panel > summary").click();
    await expect(page.locator("#history-list > li")).toHaveCount(1);
    await expect(page.locator("#history-list")).toContainText("Lượt xem 1 · Nhớ 1 · Chưa nhớ 0");
    await page.getByRole("button",{name:"Ôn từ đầu"}).click();
    await expect(page.locator("#seen-count")).toHaveText("0");
    await expect(page.locator("#save-session")).toBeDisabled();
    await page.locator("#next").click();
    await page.locator("#reveal").click();
    await page.locator("#rate-review").click();
    await page.locator("#save-session").click();
    await expect(page.locator("#history-status")).toHaveText("Đã lưu 2 phiên ôn trên thiết bị.");
    await expect(page.locator("#history-list > li")).toHaveCount(1);
    await expect(page.locator("#history-list")).toContainText("Lượt xem 2 · Nhớ 1 · Chưa nhớ 1");
    await page.getByRole("button",{name:"Lưu toàn bộ bộ ôn hiện tại"}).click();
    await expect(page.locator("#storage-status")).toHaveText("Đã lưu 2 thẻ trên thiết bị.");
    await page.reload();
    await expect(page.locator("#history-status")).toHaveText("Đã lưu 2 phiên ôn trên thiết bị.");
    await page.locator("#history-panel > summary").click();
    await expect(page.locator("#history-list")).toContainText("Lượt xem 2 · Nhớ 1 · Chưa nhớ 1");
    await page.getByRole("button",{name:"Xóa lịch sử ôn",exact:true}).click();
    await page.getByRole("button",{name:"Hủy",exact:true}).click();
    await expect(page.locator("#history-status")).toHaveText("Đã lưu 2 phiên ôn trên thiết bị.");
    await page.getByRole("button",{name:"Xóa lịch sử ôn",exact:true}).click();
    await page.getByRole("button",{name:"Xóa lịch sử",exact:true}).click();
    await expect(page.locator("#history-status")).toHaveText("Chưa có phiên ôn đã lưu.");
    await page.reload();
    await expect(page.locator("#history-status")).toHaveText("Chưa có phiên ôn đã lưu.");
    await page.getByRole("button",{name:"Mở bộ đã lưu"}).click();
    await expect(page.locator("#position")).toHaveText("2 / 2");
    await expect(page.locator("#seen-count")).toHaveText("0");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  } finally { await context.setOffline(false); }
});

test("session history retains only bounded aggregate records and survives pack replacement or deletion", async ({page}) => {
  await page.goto("/offline/index.html");
  const result = await page.evaluate(async () => {
    const path = "/offline/pack-store.js";
    const offline = await import(path);
    await offline.saveStudySession({id:"first",day:"2026-12-31",total:3,seen:2,remembered:1,review:1,privateNote:"not retained"});
    await offline.saveStudySession({id:"first",day:"2026-12-31",total:3,seen:2,remembered:2,review:0});
    const updated = await offline.listStudyHistory();
    let rejected = false;
    try { await offline.saveStudySession({id:"bad",day:"2026-12-31",total:1,seen:1,remembered:2,review:0}); }
    catch { rejected = true; }
    const pack = JSON.stringify({format:"tengo-knowledge-export",version:1,items:[
      {kind:"vocabulary",title:"A",meaning:"B"},
    ]});
    await offline.savePreparedPack(pack);
    await offline.deleteSavedPack();
    const afterDelete = await offline.listStudyHistory();
    // Seed the maximum retained history, then add one new record.
    const db = await new Promise<IDBDatabase>((resolve,reject) => {
      const req = indexedDB.open("tengo-offline-packs-v1",1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    try {
      await new Promise<void>((resolve,reject)=>{
        const tx = db.transaction("packs","readwrite");
        tx.objectStore("packs").put(Array.from({length:180},(_,i)=>({
          id:"seed-"+i,day:"2026-12-31",savedAt:i+1,total:2,seen:1,remembered:1,review:0,notes:"not retained",
        })),"session-history");
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
    const bounded = await offline.saveStudySession({id:"latest",day:"2027-01-01",total:3,seen:2,remembered:1,review:0});
    await offline.savePreparedPack(pack);
    await offline.clearStudyHistory();
    const savedPack = await offline.loadSavedPack();
    return {updated:updated.map(({id,seen,remembered,review}: {id:string,seen:number,remembered:number,review:number})=>({id,seen,remembered,review})),
      rejected,afterDelete:afterDelete.length,bounded:bounded.length,latest:bounded[0].id,
      oldest:bounded[bounded.length-1].id,extraFields:bounded.some((row: {notes?:string;privateNote?:string})=>"notes" in row || "privateNote" in row),
      cleared:(await offline.listStudyHistory()).length,packTitle:savedPack.items[0].title};
  });
  expect(result).toEqual({updated:[{id:"first",seen:2,remembered:2,review:0}],rejected:true,afterDelete:1,
    bounded:180,latest:"latest",oldest:"seed-1",extraFields:false,cleared:0,packTitle:"A"});
});


test("progress summaries roll across calendar boundaries, deduplicate and omit unrated from rate", async ({page}) => {
  await page.goto("/offline/index.html");
  const result = await page.evaluate(async () => {
    const path = "/offline/pack-store.js";
    const offline = await import(path);
    const row = (id:string, day:string, savedAt:number, seen:number, remembered:number, review:number) =>
      ({id,day,savedAt,total:6,seen,remembered,review});
    const records = [
      row("first","2026-12-27",1,4,2,1),
      row("today","2027-01-02",2,2,0,2),
      row("today","2027-01-02",3,3,1,1),
      row("extra","2027-01-02",4,1,0,0),
      row("older","2026-12-26",5,5,4,0),
      row("future","2027-01-03",6,1,1,0),
      row("invalid","2027-01-02",7,1,2,0),
    ];
    const week = offline.summarizeStudyHistory(records,7,"2027-01-02");
    const month = offline.summarizeStudyHistory(records,30,"2027-01-02");
    const noRating = offline.summarizeStudyHistory([records[3]],7,"2027-01-02");
    const leap = offline.summarizeStudyHistory([],7,"2028-03-01");
    return {week,month,noRating,leapDays:leap.days.map((d:{day:string})=>d.day)};
  });
  expect(result.week.days).toHaveLength(7);
  expect(result.week.days[0].day).toBe("2026-12-27");
  expect(result.week.days[1]).toEqual({day:"2026-12-28",sessions:0,seen:0,remembered:0,review:0,unrated:0});
  expect(result.week.totals).toEqual({sessions:3,seen:8,remembered:3,review:2,unrated:3});
  expect(result.week.rememberedRate).toBe(60);
  expect(result.month.days).toHaveLength(30);
  expect(result.month.days[0].day).toBe("2026-12-04");
  expect(result.month.totals).toEqual({sessions:4,seen:13,remembered:7,review:2,unrated:4});
  expect(result.month.rememberedRate).toBe(78);
  expect(result.noRating.rememberedRate).toBeNull();
  expect(result.leapDays).toContain("2028-02-29");
});

test("weekly and monthly progress charts work without network and clear with history", async ({page,context}) => {
  await page.setViewportSize({width:320,height:760});
  await page.goto("/offline/index.html");
  await page.getByRole("button",{name:"Chuẩn bị trang ngoại tuyến"}).click();
  await expect(page.locator("#offline-status")).toContainText("đã sẵn sàng", {timeout:20000});
  await expect.poll(()=>page.evaluate(()=>Boolean(navigator.serviceWorker.controller))).toBe(true);
  await context.setOffline(true);
  try {
    await page.reload();
    await expect(page.locator("#history-status")).toHaveText("Chưa có phiên ôn đã lưu.");
    const dates = await page.evaluate(async () => {
      const path = "/offline/pack-store.js";
      const offline = await import(path);
      const date = (n:number) => {
        const d = new Date(); d.setDate(d.getDate()-n);
        return [d.getFullYear(),String(d.getMonth()+1).padStart(2,"0"),String(d.getDate()).padStart(2,"0")].join("-");
      };
      await offline.saveStudySession({id:"today",day:date(0),total:6,seen:4,remembered:2,review:1});
      await offline.saveStudySession({id:"recent",day:date(2),total:5,seen:3,remembered:1,review:1});
      await offline.saveStudySession({id:"older",day:date(12),total:6,seen:5,remembered:4,review:0});
      return {today:date(0),older:date(12),empty:date(1)};
    });
    await page.locator("#history-panel > summary").click();
    await expect(page.locator("#trend-sessions")).toHaveText("2");
    await expect(page.locator("#trend-seen")).toHaveText("7");
    await expect(page.locator("#trend-rate")).toHaveText("60%");
    await expect(page.locator("#trend-chart g[data-day]")).toHaveCount(7);
    await page.locator("#trend-day").selectOption(dates.empty);
    await expect(page.locator("#trend-detail")).toContainText("0 phiên · 0 lượt xem");
    await page.locator("#trend-day").selectOption(dates.today);
    await expect(page.locator("#trend-detail")).toContainText("Nhớ 2 · Chưa nhớ 1 · Chưa đánh giá 1");
    await page.getByRole("button",{name:"30 ngày",exact:true}).click();
    await expect(page.locator("#trend-sessions")).toHaveText("3");
    await expect(page.locator("#trend-seen")).toHaveText("12");
    await expect(page.locator("#trend-rate")).toHaveText("78%");
    await expect(page.locator("#trend-chart g[data-day]")).toHaveCount(30);
    await page.locator("#trend-day").selectOption(dates.older);
    await expect(page.locator("#trend-detail")).toContainText("1 phiên · 5 lượt xem · Nhớ 4");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.getByRole("button",{name:"Xóa lịch sử ôn",exact:true}).click();
    await page.getByRole("button",{name:"Xóa lịch sử",exact:true}).click();
    await expect(page.locator("#trend-empty")).toBeVisible();
    await expect(page.locator("#trend-seen")).toHaveText("0");
    await expect(page.locator("#trend-rate")).toHaveText("—");
    await expect(page.locator("#trend-visual")).toBeHidden();
  } finally { await context.setOffline(false); }
});
