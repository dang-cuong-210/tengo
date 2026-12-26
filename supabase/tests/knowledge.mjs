// Real PostgreSQL constraints/RLS in a disposable in-memory PGlite database.
// This never connects to hosted Supabase and creates no real learning data.
import { PGlite } from "@electric-sql/pglite";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const db = new PGlite();
let checks = 0;
const a = "11111111-1111-4111-8111-111111111111",
  b = "22222222-2222-4222-8222-222222222222";
const tables = [
  "knowledge_items",
  "tags",
  "knowledge_tags",
  "collections",
  "collection_items",
];
const query = (s, p = []) => db.query(s, p),
  sql = (s) => db.exec(s);
const row = async (s, p = []) => (await query(s, p)).rows[0];
const denied = async (s, p = [], code) =>
  assert.rejects(query(s, p), (e) => !code || e.code === code);
const ok = async (name, fn) => {
  await fn();
  checks++;
  console.log("PASS " + name);
};
async function as(id) {
  await sql("reset role");
  await query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
  await sql("set role authenticated");
}
async function workspace(code) {
  return (
    await row("select public.create_language($1::jsonb,$2::jsonb) id", [
      JSON.stringify({ language_code: code, name: code, native_name: code }),
      "{}",
    ])
  ).id;
}
async function item(
  lang,
  title,
  kind = "vocabulary",
  attributes = {},
  meaning = "Meaning",
) {
  return await row(
    "insert into public.knowledge_items(language_id,title,kind,attributes,meaning) values($1,$2,$3,$4,$5) returning *",
    [lang, title, kind, JSON.stringify(attributes), meaning],
  );
}
const tag = async (lang, name) =>
  await row(
    "insert into public.tags(language_id,name) values($1,$2) returning *",
    [lang, name],
  );
const collection = async (lang, name) =>
  await row(
    "insert into public.collections(language_id,name) values($1,$2) returning *",
    [lang, name],
  );
const attach = async (lang, i, t) =>
  await row(
    "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id) values($1,$2,$3) returning *",
    [lang, i, t],
  );
const member = async (lang, i, c) =>
  await row(
    "insert into public.collection_items(language_id,knowledge_item_id,collection_id) values($1,$2,$3) returning *",
    [lang, i, c],
  );
async function snapshot() {
  const s = {};
  for (const t of [
    "profiles",
    "user_settings",
    "languages",
    "language_settings",
  ])
    s[t] = (await query(`select * from public.${t} order by 1`)).rows;
  return s;
}
try {
  await sql(
    `create schema auth;create role anon nologin;create role authenticated nologin;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon;grant execute on function auth.uid() to authenticated,anon;insert into auth.users values('${a}'),('${b}');`,
  );
  await sql(
    await readFile(
      new URL("../migrations/20261207210608_foundation.sql", import.meta.url),
      "utf8",
    ),
  );
  await as(a);
  await sql("select public.initialize_account()");
  const ja = await workspace("ja"),
    en = await workspace("en");
  await as(b);
  await sql("select public.initialize_account()");
  const bja = await workspace("ja");
  await sql("reset role");
  const before = await snapshot();
  await sql("begin");
  await sql(
    await readFile(
      new URL(
        "../migrations/20261208090000_knowledge_library.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  await sql("commit");
  await ok("upgrade preserves every existing Foundation row", async () =>
    assert.deepEqual(await snapshot(), before),
  );
  await ok(
    "exactly five additive tables; all RLS; no SECURITY DEFINER",
    async () => {
      const all = (
        await query(
          "select tablename,rowsecurity from pg_tables where schemaname='public'",
        )
      ).rows;
      assert.equal(all.length, 9);
      assert.equal(all.filter((x) => tables.includes(x.tablename)).length, 5);
      assert.ok(all.every((x) => x.rowsecurity));
      assert.equal(
        (
          await row(
            "select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and prosecdef",
          )
        ).n,
        0,
      );
    },
  );
  await as(a);
  const valid = [
    ["vocabulary", "cat", {}],
    [
      "grammar",
      "〜たい",
      {
        pattern: "verb stem + たい",
        explanation: "Desire",
        examples: [{ text: "食べたい", translation: "Want to eat" }],
      },
    ],
    [
      "kanji",
      "語",
      {
        onyomi: ["ゴ"],
        kunyomi: ["かたる"],
        stroke_count: 14,
        radicals: ["言"],
      },
    ],
    ["hanzi", "学", { pinyin: "xué", stroke_count: 8, traditional: "學" }],
    ["phrase", "Good morning", { context: "Greeting" }],
    ["note", "Study notes", { body: "# Notes", format: "markdown" }],
  ];
  let vocabulary;
  await ok("CRUD creates and reads all six knowledge types", async () => {
    for (const [kind, title, attrs] of valid) {
      const r = await item(ja, title, kind, attrs);
      assert.equal(r.user_id, a);
      assert.equal(r.language_id, ja);
      assert.equal(r.kind, kind);
      if (kind === "vocabulary") vocabulary = r;
    }
    assert.equal(
      (await row("select count(*)::int n from public.knowledge_items")).n,
      6,
    );
  });
  await ok(
    "CRUD updates editable data and keeps generated search in sync",
    async () => {
      await query(
        "update public.knowledge_items set title='Domestic cats',meaning='Mèo',notes='Japanese study' where id=$1",
        [vocabulary.id],
      );
      const r = await row("select * from public.knowledge_items where id=$1", [
        vocabulary.id,
      ]);
      assert.equal(r.normalized_title, "domestic cats");
      assert.match(r.search_vector, /cats/);
    },
  );
  await ok("database rejects malformed attributes for every kind", async () => {
    for (const [kind, title, attrs] of [
      ["vocabulary", "bad", { reading: 9 }],
      ["grammar", "bad", {}],
      ["kanji", "字", { stroke_count: 0 }],
      ["hanzi", "字", {}],
      ["phrase", "bad", { context: false }],
      ["note", "bad", {}],
    ])
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning,attributes) values($1,$2,$3,$4,$5)",
        [ja, title, kind, "meaning", JSON.stringify(attrs)],
        "23514",
      );
    for (const attrs of [
      null,
      [],
      { unknown: "x" },
      { examples: [{ text: "", unknown: "x" }] },
      { examples: [null] },
      { reading: "\u00a0" },
    ])
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning,attributes) values($1,$2,$3,$4,$5)",
        [ja, "invalid", "vocabulary", "meaning", JSON.stringify(attrs)],
      );
    await denied(
      "insert into public.knowledge_items(language_id,title,kind,meaning,attributes) values($1,'AB','kanji','x','{}')",
      [ja],
      "23514",
    );
    await denied(
      "insert into public.knowledge_items(language_id,title,kind,meaning,attributes) values($1,'x','vocabulary',' ','{}')",
      [ja],
      "23514",
    );
  });
  await ok(
    "expanding Unicode keys and invalid duplicate queries fail safely",
    async () => {
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning) values($1,$2,$3,$4)",
        [ja, "\ufdfa".repeat(100), "vocabulary", "x"],
        "23514",
      );
      await denied(
        "insert into public.collections(language_id,name) values($1,$2)",
        [ja, "\ufdfa".repeat(100)],
        "23514",
      );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "flashcard", "x"],
        "22023",
      );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "x".repeat(301)],
        "22023",
      );
    },
  );
  await ok("JSONB byte bounds reject oversized multibyte bodies", async () => {
    await denied(
      "insert into public.knowledge_items(language_id,title,kind,attributes) values($1,$2,$3,$4)",
      [ja, "oversized", "note", JSON.stringify({ body: "語".repeat(40000) })],
      "23514",
    );
  });
  const dup = await item(ja, "Ｔｅｓｔ　  WORD");
  await ok(
    "NFKC, case and whitespace duplicates are blocked by unique index",
    async () => {
      assert.equal(dup.normalized_title, "test word");
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning) values($1,$2,$3,$4)",
        [ja, " test\tword ", "vocabulary", "Other meaning"],
        "23505",
      );
      await item(ja, "ガ");
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning) values($1,$2,$3,$4)",
        [ja, "カ\u3099", "vocabulary", "x"],
        "23505",
      );
      await denied(
        "insert into public.knowledge_items(language_id,title,kind,meaning) values($1,'　','vocabulary','x')",
        [ja],
        "23514",
      );
    },
  );
  await ok(
    "accents preserved; different kinds and workspaces are independent",
    async () => {
      await item(ja, "café");
      await item(ja, "cafe");
      await item(en, "test word");
      await item(ja, "test word", "note", { body: "different kind" });
    },
  );
  await ok(
    "duplicate RPC is scoped, excludes self and hides tombstones",
    async () => {
      assert.equal(
        (
          await query(
            "select id from public.find_knowledge_duplicates($1,$2,$3)",
            [ja, "vocabulary", "TEST WORD"],
          )
        ).rows[0].id,
        dup.id,
      );
      assert.equal(
        (
          await query(
            "select id from public.find_knowledge_duplicates($1,$2,$3,$4)",
            [ja, "vocabulary", "test word", dup.id],
          )
        ).rows.length,
        0,
      );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [bja, "vocabulary", "test word"],
        "42501",
      );
    },
  );
  const t = await tag(ja, "Ｎ５"),
    c = await collection(ja, "Beginner"),
    te = await tag(en, "N5"),
    ce = await collection(en, "Beginner");
  const kt = await attach(ja, vocabulary.id, t.id),
    ci = await member(ja, vocabulary.id, c.id);
  await ok(
    "tag and collection CRUD; normalized names and active pair uniqueness",
    async () => {
      await denied(
        "insert into public.tags(language_id,name) values($1,$2)",
        [ja, "n5"],
        "23505",
      );
      await denied(
        "insert into public.collections(language_id,name) values($1,$2)",
        [ja, "beginner"],
        "23505",
      );
      await denied(
        "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id) values($1,$2,$3)",
        [ja, vocabulary.id, t.id],
        "23505",
      );
      await denied(
        "insert into public.collection_items(language_id,knowledge_item_id,collection_id) values($1,$2,$3)",
        [ja, vocabulary.id, c.id],
        "23505",
      );
      await query(
        "update public.tags set name='N5 updated',color='#AA00ff' where id=$1",
        [t.id],
      );
      await query(
        "update public.collections set description='Reviewed',sort_order=2 where id=$1",
        [c.id],
      );
      await query("update public.collection_items set position=5 where id=$1", [
        ci.id,
      ]);
      assert.equal(
        (
          await row(
            "select position from public.collection_items where id=$1",
            [ci.id],
          )
        ).position,
        5,
      );
      await denied(
        "update public.tags set color='red' where id=$1",
        [t.id],
        "23514",
      );
      await denied(
        "update public.collection_items set position=-1 where id=$1",
        [ci.id],
        "23514",
      );
    },
  );
  await ok("active relationships reject cross-workspace parents", async () => {
    await denied(
      "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id) values($1,$2,$3)",
      [ja, vocabulary.id, te.id],
      "23514",
    );
    await denied(
      "insert into public.collection_items(language_id,knowledge_item_id,collection_id) values($1,$2,$3)",
      [ja, vocabulary.id, ce.id],
      "23514",
    );
  });
  await ok(
    "composite FKs also reject cross-workspace tombstones, independent of triggers",
    async () => {
      await denied(
        "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id,deleted_at) values($1,$2,$3,now())",
        [ja, vocabulary.id, te.id],
        "23503",
      );
      await denied(
        "insert into public.collection_items(language_id,knowledge_item_id,collection_id,deleted_at) values($1,$2,$3,now())",
        [ja, vocabulary.id, ce.id],
        "23503",
      );
    },
  );
  await ok(
    "owner, workspace and record identity cannot be reassigned",
    async () => {
      for (const [table, id] of [
        ["knowledge_items", vocabulary.id],
        ["tags", t.id],
        ["collections", c.id],
        ["knowledge_tags", kt.id],
        ["collection_items", ci.id],
      ]) {
        await denied(`update public.${table} set user_id=$1 where id=$2`, [
          b,
          id,
        ]);
        await denied(`update public.${table} set language_id=$1 where id=$2`, [
          en,
          id,
        ]);
        await denied(
          `update public.${table} set id=gen_random_uuid() where id=$1`,
          [id],
          "23514",
        );
      }
    },
  );
  await ok(
    "soft deleting an item atomically tombstones its category links",
    async () => {
      await query(
        "update public.knowledge_items set deleted_at=now() where id=$1",
        [vocabulary.id],
      );
      for (const [table, id] of [
        ["knowledge_tags", kt.id],
        ["collection_items", ci.id],
      ])
        assert.ok(
          (
            await row(`select deleted_at from public.${table} where id=$1`, [
              id,
            ])
          ).deleted_at,
        );
      await denied(
        "update public.knowledge_tags set deleted_at=null where id=$1",
        [kt.id],
        "23514",
      );
      await denied(
        "update public.collection_items set deleted_at=null where id=$1",
        [ci.id],
        "23514",
      );
    },
  );
  await ok(
    "restore does not silently restore memberships; explicit relink works",
    async () => {
      await query(
        "update public.knowledge_items set deleted_at=null where id=$1",
        [vocabulary.id],
      );
      assert.ok(
        (
          await row(
            "select deleted_at from public.knowledge_tags where id=$1",
            [kt.id],
          )
        ).deleted_at,
      );
      await query(
        "update public.knowledge_tags set deleted_at=null where id=$1",
        [kt.id],
      );
      await query(
        "update public.collection_items set deleted_at=null where id=$1",
        [ci.id],
      );
    },
  );
  await ok(
    "tag and collection soft delete cascade and prevent new active links",
    async () => {
      await query("update public.tags set deleted_at=now() where id=$1", [
        t.id,
      ]);
      await query(
        "update public.collections set deleted_at=now() where id=$1",
        [c.id],
      );
      assert.ok(
        (
          await row(
            "select deleted_at from public.knowledge_tags where id=$1",
            [kt.id],
          )
        ).deleted_at,
      );
      assert.ok(
        (
          await row(
            "select deleted_at from public.collection_items where id=$1",
            [ci.id],
          )
        ).deleted_at,
      );
      await denied(
        "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id) values($1,$2,$3)",
        [ja, dup.id, t.id],
        "23514",
      );
      await denied(
        "insert into public.collection_items(language_id,knowledge_item_id,collection_id) values($1,$2,$3)",
        [ja, dup.id, c.id],
        "23514",
      );
      await query("update public.tags set deleted_at=null where id=$1", [t.id]);
      await query("update public.collections set deleted_at=null where id=$1", [
        c.id,
      ]);
    },
  );
  await ok(
    "tombstoned duplicate is omitted; restore conflicts never overwrite data",
    async () => {
      await query(
        "update public.knowledge_items set deleted_at=now() where id=$1",
        [dup.id],
      );
      assert.equal(
        (
          await query(
            "select id from public.find_knowledge_duplicates($1,$2,$3)",
            [ja, "vocabulary", "test word"],
          )
        ).rows.length,
        0,
      );
      const replacement = await item(ja, "test word");
      await denied(
        "update public.knowledge_items set deleted_at=null where id=$1",
        [dup.id],
        "23505",
      );
      await query(
        "update public.knowledge_items set deleted_at=now() where id=$1",
        [replacement.id],
      );
      await query(
        "update public.knowledge_items set deleted_at=null where id=$1",
        [dup.id],
      );
    },
  );
  await ok(
    "indexed full-text search uses relational fields and workspace filters",
    async () => {
      const found = (
        await query(
          "select id from public.knowledge_items where user_id=$1 and language_id=$2 and deleted_at is null and search_vector @@ websearch_to_tsquery('simple','cats')",
          [a, ja],
        )
      ).rows;
      assert.equal(found[0].id, vocabulary.id);
      assert.ok(
        (
          await query(
            "select indexname from pg_indexes where schemaname='public' and indexdef like '%USING gin%'",
          )
        ).rows.some((x) => x.indexname === "knowledge_items_search"),
      );
    },
  );
  await as(b);
  const bi = await item(bja, "test word"),
    bt = await tag(bja, "N5"),
    bc = await collection(bja, "Beginner"),
    bkt = await attach(bja, bi.id, bt.id),
    bci = await member(bja, bi.id, bc.id);
  const editorRevision = (
    await row(
      "select updated_at::text revision from public.knowledge_items where id=$1",
      [bi.id],
    )
  ).revision;
  await ok("RLS SELECT isolates two accounts on all five tables", async () => {
    for (const table of tables)
      assert.equal(
        (await query(`select * from public.${table} where user_id=$1`, [a]))
          .rows.length,
        0,
      );
  });
  await ok("RLS UPDATE isolates two accounts on all five tables", async () => {
    for (const table of tables)
      assert.equal(
        (
          await query(
            `update public.${table} set deleted_at=now() where user_id=$1 returning id`,
            [a],
          )
        ).rows.length,
        0,
      );
  });
  await ok("RLS INSERT rejects spoofed owners on all five tables", async () => {
    await denied(
      "insert into public.knowledge_items(user_id,language_id,kind,title,meaning) values($1,$2,'vocabulary','stolen','x')",
      [a, ja],
    );
    await denied(
      "insert into public.tags(user_id,language_id,name) values($1,$2,'stolen')",
      [a, ja],
    );
    await denied(
      "insert into public.collections(user_id,language_id,name) values($1,$2,'stolen')",
      [a, ja],
    );
    await denied(
      "insert into public.knowledge_tags(user_id,language_id,knowledge_item_id,tag_id) values($1,$2,$3,$4)",
      [a, ja, vocabulary.id, t.id],
    );
    await denied(
      "insert into public.collection_items(user_id,language_id,knowledge_item_id,collection_id) values($1,$2,$3,$4)",
      [a, ja, vocabulary.id, c.id],
    );
  });
  await ok(
    "foreign IDs cannot be linked under the authenticated owner",
    async () => {
      await denied(
        "insert into public.knowledge_tags(language_id,knowledge_item_id,tag_id) values($1,$2,$3)",
        [bja, bi.id, t.id],
      );
      await denied(
        "insert into public.collection_items(language_id,knowledge_item_id,collection_id) values($1,$2,$3)",
        [bja, vocabulary.id, bc.id],
      );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "test word"],
        "42501",
      );
      assert.equal(
        (
          await query(
            "select id from public.find_knowledge_duplicates($1,$2,$3)",
            [bja, "vocabulary", "test word"],
          )
        ).rows[0].id,
        bi.id,
      );
    },
  );
  await ok("hard DELETE is denied on all five tables", async () => {
    for (const [table, id] of [
      ["knowledge_items", bi.id],
      ["tags", bt.id],
      ["collections", bc.id],
      ["knowledge_tags", bkt.id],
      ["collection_items", bci.id],
    ])
      await denied(`delete from public.${table} where id=$1`, [id], "42501");
  });
  await ok(
    "timestamps are server maintained and original created_at preserved",
    async () => {
      const old = await row("select created_at from public.tags where id=$1", [
        bt.id,
      ]);
      await query(
        "update public.tags set created_at='2000-01-01',updated_at='2000-01-01' where id=$1",
        [bt.id],
      );
      const next = await row(
        "select created_at,updated_at from public.tags where id=$1",
        [bt.id],
      );
      assert.deepEqual(next.created_at, old.created_at);
      assert.ok(next.updated_at.getTime() >= old.created_at.getTime());
    },
  );
  await ok(
    "editor compare-and-swap prevents stale writes and preserves account/workspace guards",
    async () => {
      const conditional =
        "update public.knowledge_items set meaning=$1 where id=$2 and user_id=$3 and language_id=$4 and deleted_at is null and updated_at=$5::timestamptz returning id,updated_at::text revision";
      const first = (
        await query(conditional, [
          "Reviewed winner",
          bi.id,
          b,
          bja,
          editorRevision,
        ])
      ).rows;
      assert.equal(first.length, 1);
      assert.notEqual(first[0].revision, editorRevision);
      assert.equal(
        (
          await query(conditional, [
            "Stale overwrite",
            bi.id,
            b,
            bja,
            editorRevision,
          ])
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await query(conditional, [
            "Wrong workspace",
            bi.id,
            b,
            ja,
            first[0].revision,
          ])
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await query(conditional, [
            "Wrong owner",
            bi.id,
            a,
            bja,
            first[0].revision,
          ])
        ).rows.length,
        0,
      );
      assert.equal(
        (
          await row("select meaning from public.knowledge_items where id=$1", [
            bi.id,
          ])
        ).meaning,
        "Reviewed winner",
      );
    },
  );
  await ok("classification distinguishes active level tags, ordinary tags and topics under RLS", async () => {
    const complete = await item(bja, "QA classified"),
      levelOnly = await item(bja, "QA level only"),
      topicOnly = await item(bja, "QA topic only"),
      neither = await item(bja, "QA neither");
    const custom = await tag(bja, "Level: Sơ cấp"), ordinary = await tag(bja, "Travel");
    await attach(bja, complete.id, bt.id);
    await member(bja, complete.id, bc.id);
    await attach(bja, levelOnly.id, custom.id);
    await member(bja, topicOnly.id, bc.id);
    await attach(bja, topicOnly.id, ordinary.id);
    const deadLevel = await attach(bja, neither.id, bt.id);
    const deadTopic = await member(bja, neither.id, bc.id);
    await query("update public.knowledge_tags set deleted_at=now() where id=$1", [deadLevel.id]);
    await query("update public.collection_items set deleted_at=now() where id=$1", [deadTopic.id]);
    const ids = [complete.id, levelOnly.id, topicOnly.id, neither.id];
    const classification = `
      select i.id,
        not exists (
          select 1 from public.knowledge_tags kt
          join public.tags t on (t.user_id,t.language_id,t.id)=(kt.user_id,kt.language_id,kt.tag_id)
          where (kt.user_id,kt.language_id,kt.knowledge_item_id)=(i.user_id,i.language_id,i.id)
            and kt.deleted_at is null and t.deleted_at is null
            and t.normalized_name ~ '^(n[1-5]|hsk[[:space:]]*[1-9]|[abc][12]|level[[:space:]]*:[[:space:]]*[^[:space:]].*)
  await ok(
    "anonymous users cannot SELECT/INSERT/UPDATE or call duplicate RPC",
    async () => {
      for (const table of tables) {
        await denied(`select * from public.${table}`, [], "42501");
        await denied(
          `update public.${table} set deleted_at=now()`,
          [],
          "42501",
        );
        await denied(`insert into public.${table} default values`, [], "42501");
      }
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "test word"],
        "42501",
      );
    },
  );
  await as("");
  await ok(
    "authenticated role without a user claim has no access",
    async () => {
      for (const table of tables)
        assert.equal(
          (await query(`select * from public.${table}`)).rows.length,
          0,
        );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "test word"],
        "42501",
      );
    },
  );
  console.log(
    `\n${checks} Knowledge Database integration groups passed (local PostgreSQL; hosted migration not applied).`,
  );
} finally {
  await db.close();
}

        ) as lacks_level,
        not exists (
          select 1 from public.collection_items ci
          join public.collections c on (c.user_id,c.language_id,c.id)=(ci.user_id,ci.language_id,ci.collection_id)
          where (ci.user_id,ci.language_id,ci.knowledge_item_id)=(i.user_id,i.language_id,i.id)
            and ci.deleted_at is null and c.deleted_at is null
        ) as lacks_topic
      from public.knowledge_items i where i.language_id=$1 and i.id=any($2::uuid[]) and i.deleted_at is null
    `;
    const rows = (await query(classification, [bja, ids])).rows;
    const states = new Map(rows.map((r) => [r.id, [r.lacks_level, r.lacks_topic]]));
    assert.deepEqual(states.get(complete.id), [false, false]);
    assert.deepEqual(states.get(levelOnly.id), [false, true]);
    assert.deepEqual(states.get(topicOnly.id), [true, false]);
    assert.deepEqual(states.get(neither.id), [true, true]);
    await as(a);
    assert.equal((await query(classification, [bja, ids])).rows.length, 0);
    await as(b);
  });
  await sql("reset role;set role anon");
  await ok(
    "anonymous users cannot SELECT/INSERT/UPDATE or call duplicate RPC",
    async () => {
      for (const table of tables) {
        await denied(`select * from public.${table}`, [], "42501");
        await denied(
          `update public.${table} set deleted_at=now()`,
          [],
          "42501",
        );
        await denied(`insert into public.${table} default values`, [], "42501");
      }
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "test word"],
        "42501",
      );
    },
  );
  await as("");
  await ok(
    "authenticated role without a user claim has no access",
    async () => {
      for (const table of tables)
        assert.equal(
          (await query(`select * from public.${table}`)).rows.length,
          0,
        );
      await denied(
        "select * from public.find_knowledge_duplicates($1,$2,$3)",
        [ja, "vocabulary", "test word"],
        "42501",
      );
    },
  );
  console.log(
    `\n${checks} Knowledge Database integration groups passed (local PostgreSQL; hosted migration not applied).`,
  );
} finally {
  await db.close();
}
