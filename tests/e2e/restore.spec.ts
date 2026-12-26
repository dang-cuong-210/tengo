import { test, expect } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { jaId, uid } from "./fixture";
const stamp="2026-12-10T00:00:00Z";
const word={
  kind:"vocabulary",title:"新規",meaning:"mới",notes:"ghi chú",
  attributes:{reading:"しんき",examples:[{text:"新規です",translation:"mới"}]},
  created_at:stamp,updated_at:stamp,memorized_at:stamp,favorite_at:stamp,
  tags:[{name:"N5",color:"#000000"},{name:"N2",color:"#123456"}],
  topics:[{name:"Mới",description:"chủ đề mới",position:7}],
};
const file=(language_code="ja")=>({name:"tengo-restore.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify({
  format:"tengo-knowledge-export",version:1,exported_at:stamp,language:{name:"Japanese",language_code},
  items:[word,{...word,title:"漢字 日本",meaning:"Không ghi đè"}],
}))});
test("restore previews duplicates and resumes partially saved classification without overwriting data",async({page})=>{
  const state=await organizationFixture(page);
  await page.setViewportSize({width:390,height:844});
  await page.goto("/library/import");
  await page.getByRole("link",{name:"Khôi phục bản sao JSON"}).click();
  await page.getByLabel("Chọn tệp JSON Tengo").setInputFiles(file());
  await expect(page.locator(".restore-summary")).toContainText("Bỏ qua trùng");
  await expect(page.getByRole("button",{name:"Khôi phục 1 mục"})).toBeVisible();
  expect(state.requests.every(req=>req.method==="GET"||req.method==="HEAD")).toBe(true);
  let interrupted=false;
  await page.route("http://127.0.0.1:54321/rest/v1/collection_items**",async route=>{
    if(route.request().method()==="POST"&&!interrupted){interrupted=true;return route.fulfill({status:403,json:{code:"fixture_failure"}});}
    return route.fallback();
  });
  await page.getByRole("button",{name:"Khôi phục 1 mục"}).click();
  await expect(page.getByRole("alert")).toContainText("Khôi phục tạm dừng");
  expect(state.tables.knowledge_items.filter(row=>row.title==="新規")).toHaveLength(1);
  await page.getByRole("button",{name:"Tiếp tục khôi phục"}).click();
  await expect(page.locator(".restore-progress")).toContainText("1 / 1 mục");
  const restored=state.tables.knowledge_items.find(row=>row.title==="新規")!;
  expect(restored).toMatchObject({user_id:uid,language_id:jaId,memorized_at:stamp,favorite_at:stamp,attributes:word.attributes});
  expect(state.tables.knowledge_items.filter(row=>row.title==="新規")).toHaveLength(1);
  expect(state.first.meaning).toBe("chữ Hán");
  expect(state.tag.color).toBe("#B83B36");
  expect(state.tables.knowledge_tags.filter(row=>row.knowledge_item_id===restored.id)).toHaveLength(2);
  expect(state.tables.collection_items.filter(row=>row.knowledge_item_id===restored.id)).toEqual([expect.objectContaining({position:7})]);
  expect(state.requests.some(req=>req.method==="PATCH")).toBe(false);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test("rejects JSON from the wrong language before writing",async({page})=>{
  const state=await organizationFixture(page);
  await page.goto("/library/restore");
  await page.getByLabel("Chọn tệp JSON Tengo").setInputFiles(file("en"));
  await expect(page.getByRole("alert")).toContainText("Ngôn ngữ trong tệp không khớp");
  expect(state.requests.every(req=>req.method==="GET"||req.method==="HEAD")).toBe(true);
});
