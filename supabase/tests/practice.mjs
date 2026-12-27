// Disposable LOCAL DB only. Run with PGlite, or a dedicated PostgreSQL CI database
// for real multi-connection races. Never accepts a hosted connection string.
import { PGlite } from "@electric-sql/pglite";
import { Pool } from "pg";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { scheduleReview } from "../../src/lib/fsrs/engine.ts";
import { makeStudyHistoryJson } from "../../src/lib/validation/studyHistoryExport.ts";
import { parseStudyHistoryRestore } from "../../src/lib/validation/studyHistoryRestore.ts";
const url = process.env.PRACTICE_TEST_DATABASE_URL;
if (url) {
  const parsed = new URL(url);
  if (
    !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) ||
    parsed.pathname !== "/tengo_fsrs_test"
  )
    throw Error("Only disposable localhost /tengo_fsrs_test is allowed");
}
const pool = url ? new Pool({ connectionString: url, max: 6 }) : null;
const db = pool ? await pool.connect() : new PGlite();
const normalize = (x) => JSON.parse(JSON.stringify(x));
const q = async (s, p = []) => {
  const r = await db.query(s, p);
  return { ...r, rows: normalize(r.rows) };
};
const sql = (s) => (db.exec ? db.exec(s) : db.query(s));
const row = async (s, p = []) => (await q(s, p)).rows[0];
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
let checks = 0;
async function ok(name, fn) {
  await fn();
  checks++;
  console.log("PASS " + name);
}
async function denied(fn, code) {
  await assert.rejects(fn, (e) => !code || e.code === code);
}
async function as(id) {
  await sql("reset role");
  await q("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await sql("set role authenticated");
}
async function admin() {
  await sql("reset role");
}
async function command(name, lang, payload) {
  return (
    await row("select public.practice_command($1,$2,$3::jsonb) value", [
      name,
      lang,
      JSON.stringify(payload),
    ])
  ).value;
}
async function queue(lang) {
  return (await row("select public.practice_queue($1) value", [lang])).value;
}
async function workspace(code) {
  return (
    await row("select public.create_language($1::jsonb,$2::jsonb) id", [
      JSON.stringify({ language_code: code, name: code, native_name: code }),
      "{}",
    ])
  ).id;
}
async function knowledge(lang, title) {
  return await row(
    "insert into public.knowledge_items(language_id,kind,title,meaning) values($1,'vocabulary',$2,'Meaning') returning *",
    [lang, title],
  );
}
async function ensure(lang, k, direction = "forward") {
  return command("ensure_card", lang, { knowledge_item_id: k.id, direction });
}
async function session(lang, mode = "fsrs") {
  return command("start", lang, { session_id: randomUUID(), mode });
}
async function payload(card, sessionId, rating = 3, requestId = randomUUID()) {
  const now = new Date();
  const s = await scheduleReview(card, rating, 0.9, now);
  return normalize({
    request: {
      language_id: card.language_id,
      card_id: card.id,
      session_id: sessionId,
      request_id: requestId,
      expected_revision: card.revision,
      rating,
      response_ms: 1234,
    },
    next: s.next,
    reviewed_at: now.toISOString(),
    desired_retention: 0.9,
    algorithm_version: s.algorithm_version,
    scheduler_config: s.config,
    content_revision: card.content_revision,
  });
}
async function commit(p, user = a) {
  await sql("set role service_role");
  try {
    return (
      await row("select public.commit_fsrs_review($1,$2::jsonb) value", [
        user,
        JSON.stringify(p),
      ])
    ).value;
  } finally {
    await sql("reset role");
  }
}
async function getCard(id) {
  await admin();
  return (
    await row(
      "select to_jsonb(c) value from public.review_cards c where id=$1",
      [id],
    )
  ).value;
}
async function counts() {
  return row(
    "select (select count(*)::int from public.review_cards) cards,(select count(*)::int from public.review_logs) logs,(select count(*)::int from public.practice_answers) answers",
  );
}
async function snapshot() {
  const values = {};
  for (const table of [
    "profiles",
    "user_settings",
    "languages",
    "language_settings",
    "knowledge_items",
    "tags",
    "knowledge_tags",
    "collections",
    "collection_items",
  ])
    values[table] = (
      await q(
        `select to_jsonb(t) data from public.${table} t order by to_jsonb(t)::text`,
      )
    ).rows;
  return values;
}
try {
  if (pool)
    await sql(
      "drop schema public cascade;create schema public;drop schema if exists auth cascade",
    );
  await sql(`create schema auth;
 do $$begin if not exists(select 1 from pg_roles where rolname='anon') then create role anon nologin;end if;
 if not exists(select 1 from pg_roles where rolname='authenticated') then create role authenticated nologin;end if;
 if not exists(select 1 from pg_roles where rolname='service_role') then create role service_role nologin;end if;end$$;
 create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 grant usage on schema public,auth to authenticated,anon,service_role;grant execute on function auth.uid() to authenticated,anon;
 insert into auth.users values('${a}'),('${b}');`);
  for (const name of [
    "20261207210608_foundation.sql",
    "20261208090000_knowledge_library.sql",
  ])
    await sql(
      await readFile(new URL("../migrations/" + name, import.meta.url), "utf8"),
    );
  await as(a);
  await sql("select public.initialize_account()");
  const ja = await workspace("ja"),
    en = await workspace("en");
  const k = await knowledge(ja, "日本語");
  await as(b);
  await sql("select public.initialize_account()");
  const bja = await workspace("ja");
  await admin();
  const before = await snapshot();
  await sql("begin");
  await sql(
    await readFile(
      new URL(
        "../migrations/20261209090000_practice_fsrs.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await sql(
    await readFile(
      new URL(
        "../migrations/20261214164213_statistics_summary.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await sql("commit");
  const stats = async (lang, kind = null, page = 0) =>
    (
      await row(
        "select public.statistics_summary($1,$2,null,null,$3) summary",
        [lang, kind, page],
      )
    ).summary;
  await ok("Statistics is invoker-only and workspace isolated", async () => {
    for (const role of ["anon", "service_role"]) {
      await sql("set role " + role);
      await denied(() => stats(ja), "42501");
      await admin();
    }
    await as(b);
    await denied(() => stats(ja), "42501");
    assert.equal((await stats(bja)).total, 0);
    await as(a);
    assert.equal((await stats(ja)).total, 1);
    assert.equal((await stats(en)).total, 0);
    await admin();
  });
  await ok(
    "Statistics intersects active topics and levels, including RLS",
    async () => {
      await as(a);
      await sql("begin");
      const topic = await row(
        "insert into collections(language_id,name) values($1,'Japanese') returning id",
        [ja],
      );
      const level = await row(
        "insert into tags(language_id,name) values($1,'N5') returning id",
        [ja],
      );
      await q(
        "insert into collection_items(language_id,collection_id,knowledge_item_id) values($1,$2,$3)",
        [ja, topic.id, k.id],
      );
      const total = async () =>
        (
          await row(
            "select public.statistics_summary($1,'vocabulary',$2,$3)->'total' n",
            [ja, topic.id, level.id],
          )
        ).n;
      assert.equal(await total(), 0);
      await q(
        "insert into knowledge_tags(language_id,tag_id,knowledge_item_id) values($1,$2,$3)",
        [ja, level.id, k.id],
      );
      assert.equal(await total(), 1);
      await q("update tags set deleted_at=now() where id=$1", [level.id]);
      assert.equal(await total(), 0);
      await sql("rollback");
      await admin();
    },
  );
  await ok(
    "migration preserves all nine Foundation and Knowledge tables",
    async () => assert.deepEqual(await snapshot(), before),
  );
  await ok(
    "four new tables, RLS and no direct authenticated/anonymous writes",
    async () => {
      assert.equal(
        (
          await row(
            "select count(*)::int n from pg_tables where schemaname='public'",
          )
        ).n,
        13,
      );
      for (const t of [
        "review_cards",
        "review_logs",
        "practice_sessions",
        "practice_answers",
      ]) {
        assert.equal(
          (
            await row(
              "select rowsecurity from pg_tables where schemaname='public' and tablename=$1",
              [t],
            )
          ).rowsecurity,
          true,
        );
        assert.equal(
          (
            await row(
              "select has_table_privilege('authenticated',$1,'INSERT,UPDATE,DELETE') allowed",
              ["public." + t],
            )
          ).allowed,
          false,
        );
        assert.equal(
          (
            await row(
              "select has_table_privilege('anon',$1,'SELECT,INSERT,UPDATE,DELETE') allowed",
              ["public." + t],
            )
          ).allowed,
          false,
        );
      }
      assert.equal(
        (
          await row(
            "select has_function_privilege('authenticated','public.commit_fsrs_review(uuid,jsonb)','EXECUTE') allowed",
          )
        ).allowed,
        false,
      );
      assert.equal(
        (
          await row(
            "select has_function_privilege('anon','public.practice_command(text,uuid,jsonb)','EXECUTE') allowed",
          )
        ).allowed,
        false,
      );
    },
  );
  await as(a);
  let forward = await ensure(ja, k),
    reverse = await ensure(ja, k, "reverse");
  const fs = await session(ja);
  await ok(
    "two directions have independent state and creation is idempotent",
    async () => {
      assert.notEqual(forward.id, reverse.id);
      assert.equal((await ensure(ja, k)).id, forward.id);
      assert.equal(forward.repetitions, 0);
    },
  );
  await ok("RLS isolation for every table and workspace commands", async () => {
    await as(b);
    for (const t of [
      "review_cards",
      "review_logs",
      "practice_sessions",
      "practice_answers",
    ])
      assert.equal(
        (await q(`select * from public.${t} where user_id=$1`, [a])).rows
          .length,
        0,
      );
    await denied(() => ensure(bja, k), "42501");
    await denied(
      () => command("start", ja, { session_id: randomUUID(), mode: "manual" }),
      "42501",
    );
    await as(a);
    await denied(() => ensure(en, k), "42501");
    await denied(() => command("finish", en, { session_id: fs.id }), "42501");
    await denied(
      () =>
        q("update public.review_cards set repetitions=999 where id=$1", [
          forward.id,
        ]),
      "42501",
    );
  });
  const manual = await session(ja, "manual");
  await ok(
    "manual answer replay, accuracy and finish never touch FSRS",
    async () => {
      const initial = await getCard(forward.id);
      await as(a);
      const input = {
        session_id: manual.id,
        knowledge_item_id: k.id,
        request_id: randomUUID(),
        is_correct: true,
        response_ms: 100,
      };
      const answer = await command("manual_answer", ja, input);
      assert.deepEqual(await command("manual_answer", ja, input), answer);
      await denied(
        () => command("manual_answer", ja, { ...input, response_ms: 101 }),
        "23505",
      );
      await command("manual_answer", ja, {
        ...input,
        request_id: randomUUID(),
        is_correct: false,
        response_ms: 300,
      });
      const ended = await command("finish", ja, { session_id: manual.id });
      assert.equal(ended.accuracy, 0.5);
      assert.equal(ended.answer_count, 2);
      assert.equal(ended.total_response_ms, 400);
      assert.equal(
        (await command("finish", ja, { session_id: manual.id })).ended_at,
        ended.ended_at,
      );
      assert.deepEqual(await command("manual_answer", ja, input), answer);
      await denied(
        () =>
          command("manual_answer", ja, { ...input, request_id: randomUUID() }),
        "42501",
      );
      assert.deepEqual(await getCard(forward.id), initial);
      assert.equal((await counts()).logs, 0);
    },
  );
  const p = await payload(forward, fs.id);
  let first;
  await ok(
    "atomic FSRS update + immutable log + answer + session aggregate",
    async () => {
      first = await commit(p);
      await as(a);
      const report = await stats(ja, "vocabulary");
      assert.equal(report.correct, 2);
      assert.equal(report.ms, 1634);
      assert.equal(report.learned, 1);
      assert.equal(report.memory[0][4], 1);
      assert.equal(
        Object.values(report.forecast).reduce((x, y) => x + y, 0),
        1,
      );
      assert.equal((await stats(ja, "grammar")).sessions, 0);
      assert.deepEqual((await stats(ja, null, 1)).history, []);
      forward = await getCard(forward.id);
      assert.equal(forward.repetitions, 1);
      assert.equal(forward.revision, 1);
      assert.equal(first.algorithm_version, "ts-fsrs@6.0.1/FSRS-7/tengo-1");
      assert.equal(first.before_state.repetitions, 0);
      assert.equal(first.after_state.repetitions, 1);
      assert.equal((await getCard(reverse.id)).repetitions, 0);
      assert.equal(
        (
          await row(
            "select answer_count from public.practice_sessions where id=$1",
            [fs.id],
          )
        ).answer_count,
        1,
      );
    },
  );
  await ok(
    "same idempotency key replays original result; changed payload conflicts",
    async () => {
      assert.deepEqual(await commit(p), first);
      await denied(
        () => commit({ ...p, request: { ...p.request, rating: 4 } }),
        "23505",
      );
      await denied(
        () =>
          commit({ ...p, request: { ...p.request, request_id: randomUUID() } }),
        "40001",
      );
      assert.equal((await counts()).logs, 1);
    },
  );
  await ok(
    "post-mutation constraint failure rolls entire transaction back",
    async () => {
      const previous = await counts();
      const current = await getCard(reverse.id);
      const bad = await payload(current, fs.id);
      bad.scheduler_config = null;
      await denied(() => commit(bad), "23514");
      assert.deepEqual(await getCard(reverse.id), current);
      assert.deepEqual(await counts(), previous);
    },
  );
  await ok(
    "manual session, cross-account/session/workspace commits denied",
    async () => {
      const current = await getCard(reverse.id);
      const input = await payload(current, manual.id);
      await denied(() => commit(input), "42501");
      await denied(
        () =>
          commit(
            { ...input, request: { ...input.request, session_id: fs.id } },
            b,
          ),
        "42501",
      );
      await denied(
        () =>
          commit({ ...input, request: { ...input.request, language_id: en } }),
        "42501",
      );
    },
  );
  await ok(
    "updated knowledge excluded until explicit revision acknowledgement; memory preserved",
    async () => {
      await as(a);
      await q(
        "update public.knowledge_items set meaning='Updated meaning' where id=$1",
        [k.id],
      );
      const changed = (
        await row(
          "select to_jsonb(k) value from public.knowledge_items k where id=$1",
          [k.id],
        )
      ).value;
      assert.ok((await queue(ja)).needs_refresh.includes(reverse.id));
      assert.equal((await queue(ja)).cards.length, 0);
      const stale = await payload(await getCard(reverse.id), fs.id);
      await denied(() => commit(stale), "40001");
      await as(a);
      await denied(
        () =>
          command("refresh_card", ja, {
            card_id: reverse.id,
            content_revision: k.updated_at,
          }),
        "40001",
      );
      reverse = await command("refresh_card", ja, {
        card_id: reverse.id,
        content_revision: changed.updated_at,
      });
      assert.equal(reverse.repetitions, 0);
      forward = await command("refresh_card", ja, {
        card_id: forward.id,
        content_revision: changed.updated_at,
      });
      assert.equal(forward.repetitions, 1);
    },
  );
  await ok(
    "soft delete prevents queue and review; restore requires content refresh",
    async () => {
      await as(a);
      await q(
        "update public.knowledge_items set deleted_at=now() where id=$1",
        [k.id],
      );
      assert.equal((await queue(ja)).cards.length, 0);
      const input = await payload(reverse, fs.id);
      await denied(() => commit(input), "42501");
      await as(a);
      await q("update public.knowledge_items set deleted_at=null where id=$1", [
        k.id,
      ]);
      const changed = (
        await row(
          "select to_jsonb(k) value from public.knowledge_items k where id=$1",
          [k.id],
        )
      ).value;
      assert.ok((await queue(ja)).needs_refresh.includes(reverse.id));
      reverse = await command("refresh_card", ja, {
        card_id: reverse.id,
        content_revision: changed.updated_at,
      });
    },
  );
  await ok("suspension and archived workspace reject review", async () => {
    await as(a);
    reverse = await command("suspend_card", ja, {
      card_id: reverse.id,
      suspended: true,
    });
    await denied(async () => commit(await payload(reverse, fs.id)), "23514");
    await as(a);
    reverse = await command("suspend_card", ja, {
      card_id: reverse.id,
      suspended: false,
    });
    await q("select public.archive_language($1,true)", [ja]);
    await denied(() => queue(ja), "42501");
    await denied(async () => commit(await payload(reverse, fs.id)), "42501");
    await as(a);
    await q("select public.archive_language($1,false)", [ja]);
  });
  await ok(
    "new/day cap enforced at commit and learning remains available",
    async () => {
      await admin();
      await q(
        "update public.language_settings set daily_new_items_goal=1 where language_id=$1",
        [ja],
      );
      await as(a);
      assert.equal((await queue(ja)).new_remaining, 0);
      await denied(async () => commit(await payload(reverse, fs.id)), "23514");
      await admin();
      await q(
        "update public.language_settings set daily_new_items_goal=10 where language_id=$1",
        [ja],
      );
      const r = await commit(await payload(reverse, fs.id, 1));
      assert.equal(r.after_state.state, 1);
      assert.equal(r.after_state.lapses, 0);
      await admin();
      await q(
        "update public.review_cards set due_at=now()-interval '1 minute',last_review_at=now()-interval '2 minutes' where id=$1",
        [reverse.id],
      );
      await q(
        "update public.language_settings set daily_new_items_goal=1 where language_id=$1",
        [ja],
      );
      await as(a);
      assert.ok((await queue(ja)).cards.some((c) => c.id === reverse.id));
    },
  );
  await ok(
    "retention changes invalidate in-flight schedule context",
    async () => {
      const current = await getCard(reverse.id),
        pending = await payload(current, fs.id);
      await q(
        "update public.language_settings set desired_retention=.95 where language_id=$1",
        [ja],
      );
      await denied(() => commit(pending), "23514");
      await q(
        "update public.language_settings set desired_retention=.9 where language_id=$1",
        [ja],
      );
    },
  );
  await ok("expired/anonymous user cannot use API or tables", async () => {
    await as("");
    await denied(
      () => command("start", ja, { session_id: randomUUID(), mode: "manual" }),
      "42501",
    );
    await sql("reset role;set role anon");
    await denied(() => q("select public.practice_queue($1)", [ja]), "42501");
    await admin();
  });
  await ok(
    "due Review cap counts cards once; learning/relearning is uncapped",
    async () => {
      await as(a);
      const one = await ensure(en, await knowledge(en, "Due review one")),
        two = await ensure(en, await knowledge(en, "Due review two")),
        s = await session(en);
      await admin();
      await q(
        "update public.review_cards set state=2,schedule_status='review',repetitions=1,stability=3,stability_fast=2,difficulty=5,last_review_at=now()-interval '2 days',due_at=now()-interval '1 minute',scheduled_days=2 where id in ($1,$2)",
        [one.id, two.id],
      );
      await q(
        "update public.language_settings set daily_review_goal=1 where language_id=$1",
        [en],
      );
      const first = await commit(await payload(await getCard(one.id), s.id, 1));
      assert.equal(first.after_state.state, 3);
      await denied(
        async () => commit(await payload(await getCard(two.id), s.id)),
        "23514",
      );
      await as(a);
      const capped = await queue(en);
      assert.equal(capped.review_remaining, 0);
      assert.ok(!capped.cards.some((c) => c.id === two.id));
      assert.ok(!capped.cards.some((c) => c.id === one.id));
      await admin();
      await q(
        "update public.review_cards set last_review_at=now()-interval '2 minutes',due_at=now()-interval '1 minute' where id=$1",
        [one.id],
      );
      await as(a);
      assert.ok((await queue(en)).cards.some((c) => c.id === one.id));
      const continued = await commit(
        await payload(await getCard(one.id), s.id, 3),
      );
      assert.equal(continued.after_state.repetitions, 3);
    },
  );
  await ok(
    "populated logs, sessions, cards and answers remain invisible across accounts",
    async () => {
      await as(b);
      for (const table of [
        "review_cards",
        "review_logs",
        "practice_sessions",
        "practice_answers",
      ])
        assert.equal(
          (await q(`select * from public.${table} where user_id=$1`, [a])).rows
            .length,
          0,
        );
      await as(a);
      await denied(() => queue(bja), "42501");
    },
  );
  await ok(
    "calendar boundaries use timezone and handle 23/25-hour DST days",
    async () => {
      await admin();
      const dates = await row(
        "select extract(epoch from (('2026-03-09'::date::timestamp at time zone 'America/New_York')-('2026-03-08'::date::timestamp at time zone 'America/New_York')))/3600 spring,extract(epoch from (('2026-11-02'::date::timestamp at time zone 'America/New_York')-('2026-11-01'::date::timestamp at time zone 'America/New_York')))/3600 autumn",
      );
      assert.equal(Number(dates.spring), 23);
      assert.equal(Number(dates.autumn), 25);
      await as(a);
      await q(
        "update public.user_settings set timezone='Asia/Tokyo' where user_id=$1",
        [a],
      );
      const local = await queue(ja);
      assert.equal(local.timezone, "Asia/Tokyo");
      const expected = await row(
        "select (statement_timestamp() at time zone 'Asia/Tokyo')::date::text study_day",
      );
      assert.equal(local.study_date, expected.study_day);
    },
  );
  await ok(
    "FSRS accuracy treats Hard as recalled and Again as failed",
    async () => {
      await as(a);
      const c = await ensure(en, await knowledge(en, "Hard recall accuracy")),
        s = await session(en);
      await admin();
      const log = await commit(await payload(c, s.id, 2));
      assert.equal(log.rating, 2);
      assert.equal(
        (
          await row(
            "select is_correct from public.practice_answers where id=$1",
            [log.answer_id],
          )
        ).is_correct,
        true,
      );
      assert.equal(
        (
          await row(
            "select accuracy from public.practice_sessions where id=$1",
            [s.id],
          )
        ).accuracy,
        1,
      );
      const againRows = (
        await q(
          "select a.is_correct from public.review_logs r join public.practice_answers a on a.id=r.answer_id where r.rating=1",
        )
      ).rows;
      assert.ok(againRows.length > 0);
      assert.ok(againRows.every((answer) => !answer.is_correct));
    },
  );
  if (pool) {
    await ok(
      "real PostgreSQL: concurrent retry returns ONE log and ONE answer",
      async () => {
        await as(a);
        const item = await knowledge(en, "Concurrent identical"),
          card = await ensure(en, item),
          s = await session(en);
        await admin();
        const input = await payload(card, s.id);
        async function concurrent(p) {
          const connection = await pool.connect();
          try {
            await connection.query("set role service_role");
            return normalize(
              (
                await connection.query(
                  "select public.commit_fsrs_review($1,$2::jsonb) value",
                  [a, JSON.stringify(p)],
                )
              ).rows[0].value,
            );
          } finally {
            await connection.query("reset role");
            connection.release();
          }
        }
        const [one, two] = await Promise.all([
          concurrent(input),
          concurrent(input),
        ]);
        assert.equal(one.id, two.id);
        assert.equal((await getCard(card.id)).repetitions, 1);
        assert.equal(
          (
            await row(
              "select answer_count from public.practice_sessions where id=$1",
              [s.id],
            )
          ).answer_count,
          1,
        );
        await as(a);
        const item2 = await knowledge(en, "Concurrent different"),
          card2 = await ensure(en, item2);
        await admin();
        const p1 = await payload(card2, s.id),
          p2 = { ...p1, request: { ...p1.request, request_id: randomUUID() } };
        const outcomes = await Promise.allSettled([
          concurrent(p1),
          concurrent(p2),
        ]);
        assert.equal(
          outcomes.filter((x) => x.status === "fulfilled").length,
          1,
        );
        assert.equal(
          outcomes.find((x) => x.status === "rejected").reason.code,
          "40001",
        );
        assert.equal((await getCard(card2.id)).repetitions, 1);
      },
    );
    await ok(
      "real PostgreSQL: concurrent daily cap cannot be exceeded",
      async () => {
        await admin();
        await q(
          "update public.language_settings set daily_new_items_goal=1 where language_id=$1",
          [bja],
        );
        await as(b);
        const one = await ensure(bja, await knowledge(bja, "Cap one")),
          two = await ensure(bja, await knowledge(bja, "Cap two")),
          s = await session(bja);
        await admin();
        const inputs = await Promise.all([
          payload(one, s.id),
          payload(two, s.id),
        ]);
        const results = await Promise.allSettled(
          inputs.map(async (p) => {
            const connection = await pool.connect();
            try {
              await connection.query("set role service_role");
              return await connection.query(
                "select public.commit_fsrs_review($1,$2::jsonb)",
                [b, JSON.stringify(p)],
              );
            } finally {
              await connection.query("reset role");
              connection.release();
            }
          }),
        );
        assert.equal(results.filter((x) => x.status === "fulfilled").length, 1);
        assert.equal(
          results.find((x) => x.status === "rejected").reason.code,
          "23514",
        );
        assert.equal(
          (
            await row(
              "select count(*)::int n from public.review_logs where user_id=$1",
              [b],
            )
          ).n,
          1,
        );
      },
    );
  } else
    console.log(
      "INFO multi-connection MVCC races run in dedicated PostgreSQL CI; PGlite is single connection",
    );
  await ok(
    "Favorite metadata preserves content revision, RLS and review history",
    async () => {
      await admin();
      for (const name of [
        "20261217100000_knowledge_memorized.sql",
        "20261223051211_preserve_memorized_content_revision.sql",
        "20261224060241_knowledge_favorite.sql",
      ])
        await sql(
          await readFile(
            new URL("../migrations/" + name, import.meta.url),
            "utf8",
          ),
        );
      await as(a);
      const item = await knowledge(ja, "Favorite test");
      const card = await ensure(ja, item);
      await admin();
      const original = await getCard(card.id);
      const history = await counts();
      await as(b);
      assert.equal(
        (
          await q(
            "update knowledge_items set favorite_at=now() where id=$1 returning id",
            [item.id],
          )
        ).rows.length,
        0,
      );
      await as(a);
      const saved = await row(
        "update knowledge_items set favorite_at=now() where id=$1 returning *",
        [item.id],
      );
      assert.ok(saved.favorite_at);
      assert.equal(saved.updated_at, item.updated_at);
      const remembered = await row(
        "update knowledge_items set memorized_at=now() where id=$1 returning *",
        [item.id],
      );
      assert.ok(remembered.favorite_at);
      assert.equal(remembered.updated_at, item.updated_at);
      const unsaved = await row(
        "update knowledge_items set favorite_at=null where id=$1 returning *",
        [item.id],
      );
      assert.equal(unsaved.favorite_at, null);
      assert.ok(unsaved.memorized_at);
      assert.equal(unsaved.updated_at, item.updated_at);
      const noOp = await row(
        "update knowledge_items set favorite_at=null where id=$1 returning *",
        [item.id],
      );
      assert.equal(noOp.updated_at, item.updated_at);
      const changed = await row(
        "update knowledge_items set meaning='New meaning' where id=$1 returning *",
        [item.id],
      );
      assert.notEqual(changed.updated_at, item.updated_at);
      await admin();
      assert.deepEqual(await getCard(card.id), original);
      assert.deepEqual(await counts(), history);
    },
  );
  await ok(
    "Bulk classification is atomic, scoped, idempotent and preserves FSRS",
    async () => {
      await admin();
      await sql(
        await readFile(
          new URL(
            "../migrations/20261224080243_bulk_knowledge.sql",
            import.meta.url,
          ),
          "utf8",
        ),
      );
      await as(a);
      const one = await knowledge(ja, "Batch one"),
        two = await knowledge(ja, "Batch two");
      const foreign = await knowledge(en, "Other language");
      const tag = async (name) =>
        await row(
          "insert into tags(language_id,name) values($1,$2) returning id",
          [ja, name],
        );
      const old = await tag("N5"),
        level = await tag("N2"),
        ordinary = await tag("Batch ordinary");
      const topic = await row(
        "insert into collections(language_id,name) values($1,'Batch topic') returning id",
        [ja],
      );
      const ids = [one.id, two.id];
      const batch = (action, target = null, list = ids) =>
        row("select public.bulk_knowledge_edit($1,$2::uuid[],$3,$4) n", [
          ja,
          list,
          action,
          target,
        ]);
      for (const t of [old.id, ordinary.id]) await batch("add_tag", t);
      await batch("add_topic", topic.id);
      const card = await ensure(ja, one);
      await admin();
      const before = await getCard(card.id),
        history = await counts();
      await as(a);
      assert.equal((await batch("level", level.id)).n, 2);
      await batch("level", level.id);
      const links = await q(
        "select tag_id from knowledge_tags where knowledge_item_id=any($1::uuid[]) and deleted_at is null",
        [ids],
      );
      assert.equal(links.rows.length, 4);
      assert.ok(
        links.rows.every((x) => [level.id, ordinary.id].includes(x.tag_id)),
      );
      await assert.rejects(
        batch("remove_topic", topic.id, [one.id, foreign.id]),
        (e) => e.code === "42501",
      );
      assert.equal(
        (
          await row(
            "select count(*)::int n from collection_items where collection_id=$1 and deleted_at is null",
            [topic.id],
          )
        ).n,
        2,
      );
      await batch("remove_topic", topic.id);
      await batch("add_topic", topic.id);
      await batch("add_topic", topic.id);
      assert.equal(
        (
          await row(
            "select count(*)::int n from collection_items where collection_id=$1 and deleted_at is null",
            [topic.id],
          )
        ).n,
        2,
      );
      await batch("favorite");
      await batch("remember");
      const updated = await q(
        "select * from knowledge_items where id=any($1::uuid[])",
        [ids],
      );
      for (const item of updated.rows) {
        assert.ok(item.favorite_at && item.memorized_at);
        assert.equal(
          item.updated_at,
          item.id === one.id ? one.updated_at : two.updated_at,
        );
      }
      await batch("relearn");
      await batch("unfavorite");
      await as(b);
      await assert.rejects(batch("favorite"), (e) => e.code === "42501");
      await admin();
      assert.equal(
        (
          await row(
            "select has_function_privilege('anon','public.bulk_knowledge_edit(uuid,uuid[],text,uuid)','EXECUTE') allowed",
          )
        ).allowed,
        false,
      );
      assert.deepEqual(await getCard(card.id), before);
      assert.deepEqual(await counts(), history);
    },
  );
  await ok("history restore is atomic, owner-scoped and preserves genuine FSRS schedules",async()=>{
    await admin();
    await sql(await readFile(new URL("../migrations/20261227021755_restore_study_history.sql",import.meta.url),"utf8"));
    const signature="public.restore_study_history(uuid,uuid,jsonb,jsonb,boolean)";
    for(const role of ["anon","authenticated","service_role"]){
      const result=await row("select has_function_privilege($1,$2,'EXECUTE') allowed",[role,signature]);
      assert.equal(result.allowed,role==="service_role");
    }
    await as(a);
    const source=await workspace("ko"), item=await knowledge(source,"restorable");
    const card=await ensure(source,item), practice=await session(source);
    await commit(await payload(card,practice.id));
    await as(a);
    await command("finish",source,{session_id:practice.id});
    await admin();
    const read=async(table,owner,lang)=>(await q(
      `select to_jsonb(t) data from public.${table} t where user_id=$1 and language_id=$2 order by id`,[owner,lang]
    )).rows.map(r=>r.data);
    const original={
      knowledge:await read("knowledge_items",a,source),cards:await read("review_cards",a,source),
      logs:await read("review_logs",a,source),sessions:await read("practice_sessions",a,source),
      answers:await read("practice_answers",a,source),
    };
    const lang=(await row("select to_jsonb(l) data from public.languages l where id=$1",[source])).data;
    const doc=parseStudyHistoryRestore(makeStudyHistoryJson(original,lang,"UTC",new Date().toISOString()).text,"ko");
    await as(b);
    const destination=await workspace("ko"), destinationItem=await knowledge(destination,"restorable");
    await admin();
    const exact=(await row("select to_jsonb(k) data from public.knowledge_items k where id=$1",[destinationItem.id])).data;
    const bindings=[{knowledge_ref:"k1",target_id:exact.id,target_revision:exact.updated_at}];
    const destinationCounts=async()=>row(
      "select (select count(*)::int from public.review_cards where language_id=$1) cards,(select count(*)::int from public.review_logs where language_id=$1) logs,(select count(*)::int from public.practice_sessions where language_id=$1) sessions,(select count(*)::int from public.practice_answers where language_id=$1) answers",[destination]
    );
    const call=async(owner,data=doc,map=bindings,accepted=true)=>(await row(
      "select public.restore_study_history($1,$2,$3::jsonb,$4::jsonb,$5) value",
      [owner,destination,JSON.stringify(data),JSON.stringify(map),accepted]
    )).value;
    const restore=async(...args)=>{
      await sql("set role service_role");
      try{return await call(...args);}finally{await admin();}
    };
    await as(b);
    await denied(()=>call(b),"42501");
    await admin();
    await denied(()=>restore(a),"42501");
    await denied(()=>restore(b,doc,[{...bindings[0],target_revision:"2001-01-01T00:00:00Z"}]),"40001");
    if(Date.parse(exact.updated_at)!==Date.parse(doc.knowledge[0].updated_at))
      await denied(()=>restore(b,doc,bindings,false),"40001");
    const corrupted=normalize(doc);
    corrupted.review_logs[0].answer_ref="a999";
    await denied(()=>restore(b,corrupted),"22023");
    assert.deepEqual(await destinationCounts(),{cards:0,logs:0,sessions:0,answers:0});
    const protectedBefore=await snapshot();
    assert.deepEqual(await restore(b),{cards:1,logs:1,sessions:1,answers:1});
    const [restoredCard]=await read("review_cards",b,destination);
    const [restoredLog]=await read("review_logs",b,destination);
    const [restoredAnswer]=await read("practice_answers",b,destination);
    const [restoredSession]=await read("practice_sessions",b,destination);
    const originalCard=original.cards[0], originalLog=original.logs[0];
    assert.notEqual(restoredCard.id,originalCard.id);
    assert.equal(restoredCard.knowledge_item_id,exact.id);
    assert.equal(restoredCard.content_revision,exact.updated_at);
    for(const field of ["revision","stability","stability_fast","difficulty","due_at","state","repetitions","lapses"])
      assert.equal(restoredCard[field],originalCard[field]);
    assert.equal(restoredAnswer.card_id,restoredCard.id);
    assert.equal(restoredAnswer.session_id,restoredSession.id);
    assert.equal(restoredLog.card_id,restoredCard.id);
    assert.equal(restoredLog.answer_id,restoredAnswer.id);
    assert.equal(restoredLog.request_id,restoredAnswer.request_id);
    assert.notEqual(restoredAnswer.request_id,original.answers[0].request_id);
    assert.equal(restoredLog.before_state.id,restoredCard.id);
    assert.equal(restoredLog.before_state.state,originalLog.before_state.state);
    assert.equal(restoredLog.after_state.revision,originalLog.after_state.revision);
    assert.deepEqual(await read("review_cards",a,source),original.cards);
    assert.deepEqual(await snapshot(),protectedBefore);
    await denied(()=>restore(b),"40001");
    assert.deepEqual(await destinationCounts(),{cards:1,logs:1,sessions:1,answers:1});
  });
  console.log(
    `Practice database: ${checks} groups passed (${pool ? "PostgreSQL multi-connection" : "local PGlite"}).`,
  );
} finally {
  if (pool) {
    db.release();
    await pool.end();
  } else await db.close();
}
