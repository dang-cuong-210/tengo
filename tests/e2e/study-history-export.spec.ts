import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { organizationFixture } from "./organizationFixture";
import { uid, jaId, enId } from "./fixture";

async function historyFixture(page: Page, broken = false) {
  const fixture = await organizationFixture(page);
  // A previously deleted item must still be linked to its review history.
  fixture.first.deleted_at = "2026-12-09T00:00:00Z";
  const date = "2026-12-08T00:00:00Z", later = "2026-12-10T00:00:00Z";
  const owner = {user_id: uid, language_id: jaId};
  const card = {
    ...owner, id: crypto.randomUUID(), knowledge_item_id: fixture.first.id, direction: "forward",
    content_revision: fixture.first.updated_at, revision: 1, stability: 2, stability_fast: 2,
    difficulty: 5, due_at: later, last_review_at: date, repetitions: 1, lapses: 0,
    state: 2, schedule_status: "review", learning_step: 0, scheduled_days: 2,
    suspended: true, algorithm_version: "ts-fsrs@6.0.1/FSRS-7/tengo-1",
    created_at: date, updated_at: date,
  };
  const session = {
    ...owner, id: crypto.randomUUID(), mode: "fsrs", started_at: date, ended_at: later,
    answer_count: 1, correct_count: 1, total_response_ms: 700, accuracy: 1,
  };
  const answer = {
    ...owner, id: crypto.randomUUID(), session_id: session.id, knowledge_item_id: fixture.first.id,
    card_id: card.id, request_id: crypto.randomUUID(), mode: "fsrs",
    is_correct: true, response_ms: 700, answered_at: date,
  };
  const log = {
    ...owner, id: crypto.randomUUID(), card_id: card.id, answer_id: answer.id,
    session_id: session.id, request_id: answer.request_id, rating: 3, response_ms: 700,
    expected_revision: 0, reviewed_at: date, study_date: "2026-12-08", timezone: "Asia/Tokyo",
    was_new: true, desired_retention: 0.9, algorithm_version: card.algorithm_version,
    scheduler_config: {version: "FSRS-7", desiredRetention: 0.9, enableFuzz: false},
    before_state: {...card, state: 0, revision: 0, repetitions: 0},
    after_state: card,
  };
  const tables: Record<string, Array<Record<string, unknown> & {id: string; language_id: string; user_id: string}>> = {
    review_cards: [card],
    practice_sessions: [session],
    practice_answers: broken ? [] : [answer],
    review_logs: [log],
  };
  for (const table of Object.values(tables)) {
    const first = table[0];
    if (first) table.push({...first,id: crypto.randomUUID(), language_id: enId});
  }
  // Simulate a low API page cap, forcing pagination even for a small set.
  tables.practice_sessions.push({...session, id: crypto.randomUUID(), answer_count: 0,
    correct_count: 0, total_response_ms: 0, accuracy: null});
  const requests: {method: string; url: URL}[] = [];
  await page.route("http://127.0.0.1:54321/rest/v1/**", async route => {
    const request = route.request(), url = new URL(request.url());
    const table = tables[url.pathname.split("/").at(-1)!];
    if (!table) return route.fallback();
    requests.push({method: request.method(), url});
    const data = table.filter(row =>
      "eq." + row.language_id === url.searchParams.get("language_id") &&
      "eq." + row.user_id === url.searchParams.get("user_id"))
      .sort((a, b) => a.id.localeCompare(b.id));
    const offset = Number(url.searchParams.get("offset") ?? 0);
    const headers = {"Content-Range": `0-${Math.max(0,data.length-1)}/${data.length}`,
      "Access-Control-Expose-Headers": "Content-Range"};
    if (request.method() === "HEAD") return route.fulfill({status: 200, headers, body: ""});
    return route.fulfill({status: 200, headers, json: data.slice(offset, offset + 1)});
  });
  return {fixture, requests, card, session, answer, log};
}

// On short displays, a fixed bottom bar can cover a partly visible button
// during layout/font loading. Scroll the actual tap target into the usable
// area and assert it is not underneath the bar before clicking it.
async function tapExportButton(page: Page, name: string) {
  // React may keep the previous lazy route rendered while the next chunk loads.
  // Both export screens have a "Chuẩn bị tệp" button; never click the old one.
  const region = page.getByRole("region", {name: "Sao lưu lịch sử học", exact: true});
  await expect(page.getByRole("heading", {name: "Sao lưu lịch sử học", exact: true})).toBeVisible();
  const button = region.getByRole("button", {name, exact: true});
  await expect(button).toBeVisible();
  await page.evaluate(async () => { await document.fonts.ready; });
  await button.evaluate(element => element.scrollIntoView({block:"center",inline:"nearest"}));
  await expect.poll(() => button.evaluate(element => {
    const nav = document.querySelector(".bottom-nav");
    const bottom = nav && getComputedStyle(nav).display !== "none"
      ? nav.getBoundingClientRect().top : innerHeight;
    const rect = element.getBoundingClientRect();
    return rect.top >= 0 && rect.bottom <= bottom;
  })).toBe(true);
  await button.click();
}

test("backups preserve FSRS history and scope without account IDs or writes", async ({page}) => {
  await page.setViewportSize({width:390,height:844});
  const {fixture, requests, card, session, answer, log} = await historyFixture(page);
  await page.goto("/library/export");
  await page.getByRole("link", {name:"Sao lưu lịch sử học FSRS"}).click();
  await expect(page).toHaveURL(/\/library\/history-export$/);
  await expect(page.getByRole("region", {name:"Thiết lập xuất thư viện"})).toHaveCount(0);
  await tapExportButton(page, "Chuẩn bị tệp");
  await expect(page.getByRole("region", {name:"Sao lưu lịch sử học", exact:true}).getByRole("status")).toContainText("Bản sao đã sẵn sàng");
  const downloading = page.waitForEvent("download");
  await tapExportButton(page, "Tải tệp JSON");
  const download = await downloading;
  const text = await readFile(await download.path(), "utf8"), data = JSON.parse(text);
  expect(download.suggestedFilename()).toMatch(/^tengo-ja-study-history-.*\.json$/);
  expect(data).toMatchObject({format:"tengo-study-history-export",version:1,
    language:{code:"ja"},goals:{desired_retention:0.9}});
  expect(data.knowledge).toEqual([expect.objectContaining({ref:"k1",title:fixture.first.title,deleted_at:fixture.first.deleted_at})]);
  expect(data.cards).toEqual([expect.objectContaining({ref:"c1",knowledge_ref:"k1",stability:2,suspended:true})]);
  expect(data.review_logs).toEqual([expect.objectContaining({card_ref:"c1",answer_ref:"a1",rating:3,
    before_state:expect.objectContaining({revision:0,state:0}),
    after_state:expect.objectContaining({revision:1,state:2})})]);
  expect(data.sessions).toHaveLength(2);
  expect(data.answers[0].session_ref).toBe(data.sessions.find((row:{answer_count:number}) => row.answer_count === 1).ref);
  for (const id of [uid, jaId, enId, card.id, session.id, answer.id, answer.request_id, log.id, fixture.first.id])
    expect(text).not.toContain(id);
  expect(requests.length).toBeGreaterThan(8);
  expect(requests.every(req => ["GET","HEAD"].includes(req.method) &&
    req.url.searchParams.get("user_id") === "eq." + uid &&
    req.url.searchParams.get("language_id") === "eq." + jaId)).toBe(true);
  expect(fixture.requests.every(req => ["GET","HEAD"].includes(req.method))).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.goto("/settings");
  const backup = page.getByRole("region", {name: "Sao lưu dữ liệu"});
  await expect(backup.locator("dd").nth(0)).toHaveText("Chưa ghi nhận");
  await expect(backup.locator("dd").nth(1)).not.toHaveText("Chưa ghi nhận");
  await expect(backup.getByRole("link", {name: "Khôi phục thư viện JSON"})).toHaveAttribute("href", "/library/restore");
});
test("inconsistent history never offers an incomplete backup", async ({page}) => {
  await historyFixture(page, true);
  await page.goto("/library/history-export");
  await tapExportButton(page, "Chuẩn bị tệp");
  await expect(page.getByRole("alert")).toContainText("Dữ liệu lịch sử không nhất quán");
  await expect(page.getByRole("button", {name:"Tải tệp JSON"})).toHaveCount(0);
});
