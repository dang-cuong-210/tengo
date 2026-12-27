// Runs the unmodified migration in a fresh embedded PostgreSQL (PGlite).
// Supabase's managed auth schema/roles are represented by a minimal test fixture.
import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
let checks = 0;
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
const sql = (q) => db.exec(q);
const query = (q, args = []) => db.query(q, args);
async function ok(label, fn) {
  await fn();
  checks++;
  console.log(`PASS ${label}`);
}
async function denied(q, args = []) {
  await assert.rejects(query(q, args));
}
async function as(id) {
  await sql("reset role");
  await query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await sql("set role authenticated");
}
const language = (code) =>
  JSON.stringify({
    language_code: code,
    name: code,
    native_name: code,
    proficiency_level: "A1",
  });
const create = async (code) =>
  (
    await query("select public.create_language($1::jsonb,$2::jsonb) as id", [
      language(code),
      "{}",
    ])
  ).rows[0].id;
try {
  await sql(
    `create schema auth; create role anon nologin; create role authenticated nologin; create role service_role nologin; create table auth.users(id uuid primary key); create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$; grant usage on schema auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon; insert into auth.users values ('${a}'),('${b}');`,
  );
  for (const file of (await readdir(new URL("../migrations/", import.meta.url)))
    .filter((f) => f.endsWith(".sql"))
    .sort())
    await sql(
      await readFile(new URL(`../migrations/${file}`, import.meta.url), "utf8"),
    );
  await ok(
    "Foundation regression: four original tables, RLS enabled, no unexpected SECURITY DEFINER",
    async () => {
      const tables = (
        await query(
          "select tablename,rowsecurity from pg_tables where schemaname='public' and tablename in ('profiles','user_settings','languages','language_settings')",
        )
      ).rows;
      assert.equal(tables.length, 4);
      assert.ok(tables.every((t) => t.rowsecurity));
      assert.equal(
        (
          await query(
            "select count(*)::int as n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and prosecdef and p.oid not in ('public.practice_command(text,uuid,jsonb)'::regprocedure,'public.commit_fsrs_review(uuid,jsonb)'::regprocedure,'public.restore_study_history(uuid,uuid,jsonb,jsonb,boolean)'::regprocedure)",
          )
        ).rows[0].n,
        0,
      );
    },
  );
  await ok("restore RPC is restricted to the service role",async()=>{
    const signature="public.restore_study_history(uuid,uuid,jsonb,jsonb,boolean)";
    for(const role of ["anon","authenticated","service_role"]){
      const {rows}=await query("select has_function_privilege($1,$2,'EXECUTE') as allowed",[role,signature]);
      assert.equal(rows[0].allowed,role==="service_role");
    }
  });
  await as(a);
  await ok("account initialization is idempotent", async () => {
    await sql(
      "select public.initialize_account();select public.initialize_account();",
    );
    assert.equal((await query("select * from public.profiles")).rows.length, 1);
  });
  const ja = await create("ja"),
    en = await create("en");
  await ok("language and goals created together", async () =>
    assert.equal(
      (await query("select * from public.language_settings")).rows.length,
      2,
    ),
  );
  await ok("duplicate code rejected, including archived records", async () => {
    await denied("select public.create_language($1::jsonb,$2::jsonb)", [
      language("ja"),
      "{}",
    ]);
    await query("select public.archive_language($1,true)", [ja]);
    await denied("select public.create_language($1::jsonb,$2::jsonb)", [
      language("ja"),
      "{}",
    ]);
  });
  await ok("archive moves active workspace; restore works", async () => {
    assert.equal(
      (await query("select active_language_id from public.user_settings"))
        .rows[0].active_language_id,
      en,
    );
    await query("select public.archive_language($1,false)", [ja]);
    assert.equal(
      (
        await query("select is_archived from public.languages where id=$1", [
          ja,
        ])
      ).rows[0].is_archived,
      false,
    );
  });
  await ok("invalid goals roll back language creation", async () => {
    await denied("select public.create_language($1::jsonb,$2::jsonb)", [
      language("fr"),
      '{"daily_study_minutes":0}',
    ]);
    assert.equal(
      (await query("select * from public.languages where language_code='fr'"))
        .rows.length,
      0,
    );
  });
  await ok(
    "reorder persists and rejects incomplete/duplicate lists",
    async () => {
      await query("select public.reorder_languages($1::uuid[])", [[en, ja]]);
      assert.equal(
        (await query("select id from public.languages order by sort_order"))
          .rows[0].id,
        en,
      );
      await denied("select public.reorder_languages($1::uuid[])", [[ja, ja]]);
    },
  );
  await ok("atomic editing and goal validation", async () => {
    await query("select public.edit_language($1,$2::jsonb,$3::jsonb)", [
      ja,
      language("ja"),
      '{"daily_new_items_goal":12,"daily_review_goal":25,"daily_study_minutes":30,"desired_retention":0.92}',
    ]);
    assert.equal(
      (
        await query(
          "select daily_study_minutes from public.language_settings where language_id=$1",
          [ja],
        )
      ).rows[0].daily_study_minutes,
      30,
    );
  });
  await ok("settings persist and reject invalid theme/timezone", async () => {
    await sql(
      "update public.user_settings set theme='dark',timezone='Asia/Tokyo'",
    );
    assert.equal(
      (await query("select theme from public.user_settings")).rows[0].theme,
      "dark",
    );
    await denied("update public.user_settings set theme='invalid'");
    await denied("update public.user_settings set timezone='Invalid/Zone'");
  });
  await as(b);
  await sql("select public.initialize_account()");
  const ko = await create("ko");
  await ok("second account cannot read any first-account rows", async () => {
    for (const table of [
      "profiles",
      "user_settings",
      "languages",
      "language_settings",
    ]) {
      const owner = table === "profiles" ? "id" : "user_id";
      assert.equal(
        (await query(`select * from public.${table} where ${owner}=$1`, [a]))
          .rows.length,
        0,
      );
    }
  });
  await ok("cross-account updates affect zero rows", async () => {
    assert.equal(
      (
        await query(
          "update public.languages set name=$1 where id=$2 returning id",
          ["stolen", ja],
        )
      ).rows.length,
      0,
    );
  });
  await ok(
    "cross-account inserts and owner transfers rejected on all tables",
    async () => {
      await denied("update public.languages set user_id=$1 where id=$2", [
        a,
        ko,
      ]);
      await denied("update public.profiles set id=$1 where id=$2", [a, b]);
      await denied(
        "update public.user_settings set user_id=$1 where user_id=$2",
        [a, b],
      );
      await denied(
        "update public.language_settings set user_id=$1 where language_id=$2",
        [a, ko],
      );
      await denied(
        "insert into public.languages(user_id,language_code,name,native_name) values($1,'es','Spanish','Español')",
        [a],
      );
      await denied(
        "insert into public.language_settings(language_id,user_id) values($1,$2)",
        [ja, b],
      );
    },
  );
  await ok(
    "foreign active workspace and cross-account RPC rejected",
    async () => {
      await denied("update public.user_settings set active_language_id=$1", [
        ja,
      ]);
      await denied("select public.archive_language($1,true)", [ja]);
      await denied("select public.edit_language($1,$2::jsonb,$3::jsonb)", [
        ja,
        language("ja"),
        "{}",
      ]);
    },
  );
  await ok(
    "onboarding completes atomically and supports repeated submission",
    async () => {
      const args = [
        "Mai",
        JSON.stringify([JSON.parse(language("de"))]),
        "{}",
        "de",
        "Asia/Ho_Chi_Minh",
      ];
      await query(
        "select public.complete_onboarding($1,$2::jsonb,$3::jsonb,$4,$5)",
        args,
      );
      await query(
        "select public.complete_onboarding($1,$2::jsonb,$3::jsonb,$4,$5)",
        args,
      );
      assert.equal(
        (await query("select display_name from public.profiles")).rows[0]
          .display_name,
        "Mai",
      );
      await denied(
        "select public.complete_onboarding($1,$2::jsonb,$3::jsonb,$4,$5)",
        [
          "Bad",
          JSON.stringify([JSON.parse(language("it"))]),
          "{}",
          "missing",
          "UTC",
        ],
      );
      assert.equal(
        (await query("select * from public.languages where language_code='it'"))
          .rows.length,
        0,
      );
    },
  );
  await as(a);
  await ok(
    "archiving all leaves a safe null selection; archived selection denied",
    async () => {
      await query("select public.archive_language($1,true)", [ja]);
      await query("select public.archive_language($1,true)", [en]);
      assert.equal(
        (await query("select active_language_id from public.user_settings"))
          .rows[0].active_language_id,
        null,
      );
      await denied("update public.user_settings set active_language_id=$1", [
        ja,
      ]);
      await query("select public.archive_language($1,false)", [ja]);
      assert.equal(
        (await query("select active_language_id from public.user_settings"))
          .rows[0].active_language_id,
        ja,
      );
    },
  );
  await ok("hard delete is unavailable", async () => {
    await denied("delete from public.languages where id=$1", [ja]);
  });
  await sql("reset role;set role anon");
  await ok(
    "anonymous roles cannot read/write personal tables or call RPCs",
    async () => {
      for (const t of [
        "profiles",
        "user_settings",
        "languages",
        "language_settings",
      ])
        await denied(`select * from public.${t}`);
      await denied("select public.initialize_account()");
    },
  );
  console.log(
    `\n${checks} database integration groups passed (embedded PostgreSQL; not hosted Supabase Auth/PostgREST).`,
  );
} finally {
  await db.close();
}
