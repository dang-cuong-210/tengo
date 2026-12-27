import { test, expect, type Page } from "@playwright/test";
import { organizationFixture } from "./organizationFixture";
import { uid, jaId } from "./fixture";
import { sampleHistory } from "../studyHistorySample";

async function restoreFixture(page: Page, existing = 0, apiStatus = 200) {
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
  const writes: {body:unknown;authorized:boolean}[]=[];
  await page.route("http://127.0.0.1:54321/functions/v1/study-history-restore",async route=>{
    const request=route.request();
    const headers={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"POST, OPTIONS"};
    if(request.method()==="OPTIONS") return route.fulfill({status:204,headers});
    writes.push({body:request.postDataJSON(),authorized:request.headers().authorization?.startsWith("Bearer ")??false});
    return route.fulfill({status:apiStatus,headers,json:apiStatus===200?{cards:1,logs:1,sessions:1,answers:1}:{error:"Conflict"}});
  });
  return {fixture,requests,writes};
}
function upload(page:Page, text:string) {
  return page.getByLabel("Chọn tệp lịch sử học JSON").setInputFiles({
    name:"study-history.json",mimeType:"application/json",buffer:Buffer.from(text,"utf8"),
  });
}
test("validates a backup and matches identities without uploading or writing data",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  const {fixture,requests,writes}=await restoreFixture(page);
  await page.goto("/settings");
  await page.getByRole("link",{name:"Khôi phục lịch sử FSRS"}).click();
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
  const button=page.getByRole("button",{name:"Khôi phục lịch sử",exact:true});
  await expect(button).toBeDisabled();
  expect(writes).toHaveLength(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  await page.getByLabel("Đây là bản sao của tôi và tôi tin cậy nội dung tệp.").check();
  await expect(button).toBeEnabled();
  await button.click();
  await expect(page.locator(".history-restore-result")).toContainText("Đã khôi phục lịch sử học");
  expect(writes).toHaveLength(1);
  expect(writes[0]).toMatchObject({authorized:true,body:{workspace_id:jaId,confirm_unsigned_history:true,accept_changed:false,bindings:[{knowledge_ref:"k1",target_id:fixture.first.id,target_revision:fixture.first.updated_at}],document:{format:"tengo-study-history-export"}}});
});
test("shows conflicts and missing source knowledge without touching current history",async({page})=>{
  const {fixture,requests,writes}=await restoreFixture(page,2);
  fixture.first.deleted_at="2026-12-11T00:00:00Z";
  await page.goto("/library/history-restore");
  await upload(page,sampleHistory().file.text);
  const status=page.locator(".history-restore-result");
  await expect(status).toContainText("Thiếu kiến thức");
  await expect(status).toContainText("2 bản ghi luyện tập");
  await expect(status).toContainText("khôi phục kiến thức JSON");
  expect(requests.every(req=>req.method==="HEAD")).toBe(true);
  await expect(page.getByRole("button",{name:"Khôi phục lịch sử",exact:true})).toHaveCount(0);
  expect(writes).toHaveLength(0);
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

test("requires content confirmation and does not retry after a server conflict",async({page})=>{
  const {writes}=await restoreFixture(page,0,409);
  await page.goto("/library/history-restore");
  await upload(page,sampleHistory("2026-12-07T00:00:00Z").file.text);
  const button=page.getByRole("button",{name:"Khôi phục lịch sử",exact:true});
  await page.getByLabel("Đây là bản sao của tôi và tôi tin cậy nội dung tệp.").check();
  await expect(button).toBeDisabled();
  await page.getByLabel("Tôi đã đối chiếu nội dung và đồng ý liên kết lịch ôn với 1 mục đã sửa.").check();
  await button.click();
  await expect(page.getByRole("alert")).toContainText("Lịch sử hoặc kiến thức đã thay đổi");
  await expect(button).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(writes[0].body).toMatchObject({accept_changed:true});
});
test("blocks changed titles rather than attaching schedules to a different item",async({page})=>{
  const {fixture,writes}=await restoreFixture(page);
  fixture.first.title="漢字 日本 renamed";
  await page.goto("/library/history-restore");
  await upload(page,sampleHistory().file.text);
  await expect(page.locator(".history-restore-result")).toContainText("Tiêu đề khác bản sao");
  await expect(page.getByRole("button",{name:"Khôi phục lịch sử",exact:true})).toHaveCount(0);
  expect(writes).toHaveLength(0);
});
