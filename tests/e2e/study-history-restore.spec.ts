import { test, expect, type Page } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { uid, jaId } from "./fixture";
import { sampleHistory } from "../studyHistorySample";

async function restoreFixture(page: Page, existing = 0) {
  const fixture = await organizationFixture(page);
  const requests: {method:string;url:URL}[]=[];
  await page.route("http://127.0.0.1:54321/rest/v1/**",async route=>{
    const request=route.request(),url=new URL(request.url());
    const table=url.pathname.split("/").at(-1)!;
    if(!["review_cards","review_logs","practice_sessions","practice_answers"].includes(table))return route.fallback();
    requests.push({method:request.method(),url});
    const count=table==="review_cards"?existing:0;
    return route.fulfill({status:200,body:"",headers:{"Content-Range":`0-${Math.max(0,count-1)}/${count}`,"Access-Control-Expose-Headers":"Content-Range"}});
  });
  return {fixture,requests};
}
function upload(page:Page, text:string) {
  return page.getByLabel("Chọn tệp lịch sử học JSON").setInputFiles({
    name:"study-history.json",mimeType:"application/json",buffer:Buffer.from(text,"utf8"),
  });
}
test("validates a backup and matches identities without uploading or writing data",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const {fixture,requests}=await restoreFixture(page);
  await page.goto("/settings");
  await page.getByRole("link",{name:"Kiểm tra bản sao FSRS"}).click();
  await upload(page,sampleHistory(String(fixture.first.updated_at)).file.text);
  const status=page.locator(".history-restore-result");
  await expect(status).toContainText("Đã kiểm tra tệp hợp lệ");
  await expect(status).toContainText("Đã qua kiểm tra sơ bộ");
  await expect(status).toContainText("Trùng thông tin tham chiếu");
  expect(requests).toHaveLength(4);
  expect(requests.every(req=>req.method==="HEAD"&&req.url.searchParams.get("user_id")==="eq."+uid&&
    req.url.searchParams.get("language_id")==="eq."+jaId)).toBe(true);
  expect(fixture.requests.every(req=>req.method==="GET"||req.method==="HEAD")).toBe(true);
  expect(fixture.requests.every(req=>!decodeURIComponent(req.url.toString()).includes("漢字") && req.body === null)).toBe(true);
  await expect(page.getByRole("button",{name:"Khôi phục lịch sử",exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
});
test("shows conflicts and missing source knowledge without touching current history",async({page})=>{
  const {fixture,requests}=await restoreFixture(page,2);
  fixture.first.deleted_at="2026-12-11T00:00:00Z";
  await page.goto("/library/history-restore");
  await upload(page,sampleHistory().file.text);
  const status=page.locator(".history-restore-result");
  await expect(status).toContainText("Thiếu kiến thức");
  await expect(status).toContainText("2 bản ghi luyện tập");
  await expect(status).toContainText("khôi phục kiến thức JSON");
  expect(requests.every(req=>req.method==="HEAD")).toBe(true);
});
test("rejects mismatched language and invalid links before reading history",async({page})=>{
  const {requests}=await restoreFixture(page);
  await page.goto("/library/history-restore");
  const raw=JSON.parse(sampleHistory().file.text);
  raw.language.code="zh";
  await upload(page,JSON.stringify(raw));
  await expect(page.getByRole("alert")).toContainText("ngôn ngữ khác");
  raw.language.code="ja";raw.knowledge=[];
  await upload(page,JSON.stringify(raw));
  await expect(page.getByRole("alert")).toContainText("không nhất quán");
  expect(requests).toHaveLength(0);
  await expect(page.locator(".history-restore-result")).toHaveCount(0);
});
