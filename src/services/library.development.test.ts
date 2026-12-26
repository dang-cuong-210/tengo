// @vitest-environment node
// Explicit opt-in only. Use two disposable, confirmed users in Tengo Development.
// Credentials are read from an external file and never written to test reports.
import { readFile, writeFile } from "node:fs/promises";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { it, expect, vi } from "vitest";
import type { Database } from "../lib/supabase/database.types";
import type { KnowledgeInput } from "../lib/validation/knowledge";
import { knowledgeService } from "./knowledge";
import { tagService } from "./tags";
import { collectionService } from "./collections";
import { libraryService } from "./library";
import { duplicateService } from "./duplicates";
const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock("../lib/supabase/client", () => ({ db: getClient }));
it.skipIf(process.env.TENGO_LIVE_QA !== "1")(
  "Development: actual JWT CRUD, ownership, workspace, relationships and UI read services",
  async () => {
    const credentialPath = process.env.TENGO_QA_CREDENTIALS,
      reportPath = process.env.TENGO_QA_REPORT;
    if (!credentialPath || !reportPath)
      throw new Error("Explicit credential and report paths are required.");
    const fixture = JSON.parse(await readFile(credentialPath, "utf8")) as {
      project: string;
      accounts: { email: string; password: string }[];
    };
    expect(fixture.project).toBe("rujqcmiuwskqvaixotma");
    expect(fixture.accounts).toHaveLength(2);
    expect(
      fixture.accounts.every((a) =>
        /^tengo-library-[ab]-\d{8}@example\.invalid$/.test(a.email),
      ),
    ).toBe(true);
    const url = import.meta.env.VITE_SUPABASE_URL,
      key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
    expect(new URL(url).hostname).toBe("rujqcmiuwskqvaixotma.supabase.co");
    expect(key.startsWith("sb_publishable_")).toBe(true);
    const clients = fixture.accounts.map(() =>
      createClient<Database>(url, key, {
        auth: {
          persistSession: false,
          autoRefreshToken: false,
          detectSessionInUrl: false,
        },
        global: {
          fetch: (url, options) =>
            fetch(url, { ...options, signal: AbortSignal.timeout(20000) }),
        },
      }),
    );
    const users: string[] = [],
      checks: string[] = [];
    const pass = (name: string) => {
      checks.push(name);
      console.info("Development QA:", name);
    };
    const ok = <R extends { data: unknown; error: unknown }>(
      r: R,
    ): NonNullable<R["data"]> => {
      if (r.error) throw r.error;
      // Void RPCs correctly return null; row-returning callers assert their data.
      return r.data as NonNullable<R["data"]>;
    };
    for (let i = 0; i < 2; i++) {
      const auth = ok(
        await clients[i].auth.signInWithPassword(fixture.accounts[i]),
      );
      expect(auth.user?.email_confirmed_at).toBeTruthy();
      expect(auth.session?.access_token.split(".")).toHaveLength(3);
      users.push(auth.user!.id);
      ok(
        await clients[i].rpc("complete_onboarding", {
          p_name: `Library QA ${i ? "B" : "A"}`,
          p_languages: [
            {
              language_code: "ja",
              name: "Japanese",
              native_name: "日本語",
              proficiency_level: "N5",
            },
            {
              language_code: "zh",
              name: "Chinese",
              native_name: "中文",
              proficiency_level: "HSK1",
            },
            {
              language_code: "en",
              name: "English",
              native_name: "English",
              proficiency_level: "A1",
            },
          ],
          p_goals: {
            daily_new_items_goal: 10,
            daily_review_goal: 20,
            daily_study_minutes: 15,
            desired_retention: 0.9,
          },
          p_active_code: "ja",
          p_timezone: "Asia/Tokyo",
        }),
      );
    }
    pass(
      "Two confirmed disposable users authenticated with real JWT; Foundation onboarding persisted",
    );
    // A resumed run tombstones only its explicitly disposable accounts' previous fixtures.
    for (let i = 0; i < clients.length; i++)
      for (const table of [
        "knowledge_tags",
        "collection_items",
        "knowledge_items",
        "tags",
        "collections",
      ] as const)
        ok(
          await clients[i]
            .from(table)
            .update({ deleted_at: new Date().toISOString() })
            .eq("user_id", users[i])
            .is("deleted_at", null)
            .select("id"),
        );
    const [a, b] = clients;
    let current: SupabaseClient<Database> = a;
    getClient.mockImplementation(() => current);
    const languages = ok(await a.from("languages").select("*")),
      ja = languages.find((l) => l.language_code === "ja")!.id,
      zh = languages.find((l) => l.language_code === "zh")!.id,
      en = languages.find((l) => l.language_code === "en")!.id;
    const bLanguage = ok(
      await b.from("languages").select("*").eq("language_code", "ja").single(),
    ).id;
    expect((await libraryService.home(ja)).total).toBe(0);
    pass("Empty home returns exact zero counts");
    const inputs: KnowledgeInput[] = [
      {
        kind: "vocabulary",
        title: "木漏れ日",
        meaning: "Ánh nắng xuyên qua tán lá",
        notes: "Tài khoản nghiệm thu tạm thời — sẽ được dọn sạch.",
        attributes: {
          reading: "こもれび",
          part_of_speech: ["Danh từ"],
          examples: [
            {
              text: "木漏れ日が美しい。",
              translation: "Nắng xuyên tán lá thật đẹp.",
            },
          ],
        },
      },
      {
        kind: "grammar",
        title: "〜ながら",
        attributes: {
          pattern: "Vます + ながら",
          explanation: "Diễn tả hai hành động xảy ra đồng thời.",
          examples: [
            {
              text: "音楽を聞きながら勉強する。",
              translation: "Vừa nghe nhạc vừa học.",
            },
          ],
        },
      },
      {
        kind: "kanji",
        title: "森",
        meaning: "Rừng",
        attributes: {
          onyomi: ["シン"],
          kunyomi: ["もり"],
          stroke_count: 12,
          radicals: ["木"],
          examples: [{ text: "森を歩く。", translation: "Đi bộ trong rừng." }],
        },
      },
      {
        kind: "hanzi",
        title: "學",
        meaning: "Học",
        attributes: {
          pinyin: "xué",
          simplified: "学",
          traditional: "學",
          stroke_count: 16,
        },
      },
      {
        kind: "phrase",
        title: "お疲れさまでした",
        meaning: "Cảm ơn vì đã làm việc vất vả",
        attributes: {
          reading: "おつかれさまでした",
          context: "Chào đồng nghiệp sau giờ làm việc.",
        },
      },
      {
        kind: "note",
        title: "Một thói quen nhỏ",
        attributes: {
          body: "毎日、少しずつ。\nMỗi ngày, một chút tiến bộ.\nSmall steps matter.",
          format: "plain",
        },
      },
    ];
    const items = [];
    for (const input of inputs)
      items.push(await knowledgeService.create(ja, input));
    expect(await knowledgeService.counts(ja)).toEqual({
      vocabulary: 1,
      grammar: 1,
      kanji: 1,
      hanzi: 1,
      phrase: 1,
      note: 1,
    });
    pass(
      "All six knowledge kinds created through validated Phase 2.1 services; exact counts",
    );
    await expect(knowledgeService.create(ja, inputs[0])).rejects.toMatchObject({
      code: "knowledge_duplicate",
    });
    expect(
      (
        await duplicateService.find(ja, {
          kind: "vocabulary",
          title: "木漏れ日",
        })
      ).length,
    ).toBe(1);
    pass("Canonical duplicate detection and duplicate constraint");
    const updated = await knowledgeService.update(ja, items[0].id, {
      ...inputs[0],
      meaning: "Nắng xuyên tán lá — đã cập nhật",
    });
    expect(updated.meaning).toContain("đã cập nhật");
    expect((await knowledgeService.get(ja, updated.id)).meaning).toBe(
      updated.meaning,
    );
    pass("Update and read knowledge through actual service/SDK/Data API");
    const tag = await tagService.create(ja, {
        name: "Thiên nhiên",
        color: "#356B53",
      }),
      collection = await collectionService.create(ja, {
        name: "Nhật ngữ mỗi ngày",
        description: "Những điều nhỏ bé đáng nhớ.",
      });
    await tagService.attach(ja, updated.id, tag.id);
    await collectionService.addItem(ja, collection.id, updated.id);
    const detail = await libraryService.detail(ja, updated.id);
    expect(detail.tags[0].name).toBe("Thiên nhiên");
    expect(detail.collections[0].id).toBe(collection.id);
    expect(
      (await libraryService.collectionPage(ja, collection.id)).items[0].id,
    ).toBe(updated.id);
    pass("Detail reads real tags and collections; collection item ordering");
    // Actual PostgREST anti-joins: ordinary tags don't count as a level,
    // and classification filters compose with search and workspace isolation.
    expect(
      (await knowledgeService.list(ja, { missingClassification: "level" }))
        .map((r) => r.id),
    ).toContain(updated.id);
    expect(
      (await knowledgeService.list(ja, { missingClassification: "topic" }))
        .map((r) => r.id),
    ).not.toContain(updated.id);
    const qaLevel = await tagService.create(ja, { name: "N5" });
    await tagService.attach(ja, updated.id, qaLevel.id);
    for (const missingClassification of ["level", "topic", "either", "both"] as const) {
      expect(
        (await knowledgeService.list(ja, { missingClassification })).map((r) => r.id),
      ).not.toContain(updated.id);
    }
    const missingSearch = {
      missingClassification: "either" as const,
      search: "こもれ",
      searchMode: "contains" as const,
    };
    expect(await knowledgeService.list(ja, missingSearch)).toEqual([]);
    await tagService.softDelete(ja, qaLevel.id);
    expect((await knowledgeService.list(ja, missingSearch)).map((r) => r.id)).toEqual([updated.id]);
    expect(await knowledgeService.list(en, missingSearch)).toEqual([]);
    current = b;
    expect(await knowledgeService.list(ja, missingSearch)).toEqual([]);
    current = a;
    pass("Missing classification anti-joins before pagination, custom filters and JWT isolation");

    expect(
      (
        await knowledgeService.list(ja, {
          search: "こもれ",
          searchMode: "contains",
        })
      )[0].id,
    ).toBe(updated.id);
    expect(
      (
        await knowledgeService.list(ja, {
          search: "毎日",
          searchMode: "contains",
        })
      ).some((item) => item.kind === "note"),
    ).toBe(true);
    expect(
      (
        await knowledgeService.list(ja, {
          search: "xué",
          searchMode: "contains",
        })
      ).some((item) => item.kind === "hanzi"),
    ).toBe(true);
    const special = await knowledgeService.create(en, {
      kind: "note",
      title: '100% _* (a), "b" \\ [x] 日本 中文',
      attributes: { body: "Special search literal fixture" },
    });
    for (const search of ["100%", "_*", '(a), "b"', "\\ [x]", "日本", "中文"])
      expect(
        (
          await knowledgeService.list(en, { search, searchMode: "contains" })
        ).map((item) => item.id),
      ).toContain(special.id);
    expect(
      await knowledgeService.list(en, {
        search: "notpresent|.*",
        searchMode: "contains",
      }),
    ).toEqual([]);
    pass(
      "Literal substring search: Japanese, Chinese, readings, pinyin, punctuation, quotes, backslashes; no regex injection",
    );
    expect((await libraryService.home(en)).total).toBe(1);
    expect(await knowledgeService.list(zh)).toEqual([]);
    await expect(knowledgeService.get(en, updated.id)).rejects.toMatchObject({
      code: "PGRST116",
    });
    const zhItem = await knowledgeService.create(zh, {
      kind: "hanzi",
      title: "学",
      meaning: "Học",
      attributes: {
        pinyin: "xué",
        simplified: "学",
        traditional: "學",
        stroke_count: 8,
      },
    });
    await expect(
      collectionService.addItem(zh, collection.id, zhItem.id),
    ).rejects.toMatchObject({ code: "23514" });
    pass(
      "Workspace-scoped read/count/detail and cross-workspace relationship rejection",
    );
    current = b;
    expect(await knowledgeService.list(ja)).toEqual([]);
    expect((await libraryService.home(ja)).total).toBe(0);
    await expect(knowledgeService.get(ja, updated.id)).rejects.toMatchObject({
      code: "PGRST116",
    });
    for (const table of [
      "knowledge_items",
      "tags",
      "knowledge_tags",
      "collections",
      "collection_items",
    ] as const)
      expect(
        ok(await b.from(table).select("id").eq("user_id", users[0])),
      ).toEqual([]);
    expect(
      ok(
        await b
          .from("knowledge_items")
          .update({ meaning: "forbidden" })
          .eq("id", updated.id)
          .select(),
      ),
    ).toEqual([]);
    expect(
      (
        await b.from("knowledge_items").insert({
          user_id: users[0],
          language_id: ja,
          kind: "vocabulary",
          title: "forbidden",
          meaning: "forbidden",
          attributes: {},
        })
      ).error?.code,
    ).toBe("42501");
    expect(
      (
        await b.from("knowledge_tags").insert({
          user_id: users[1],
          language_id: bLanguage,
          knowledge_item_id: updated.id,
          tag_id: tag.id,
        })
      ).error?.code,
    ).toBe("23514");
    pass(
      "Two-account RLS isolation across all five tables; cross-account read/write/link rejection",
    );
    current = a;
    const removed = await knowledgeService.softDelete(ja, updated.id);
    expect(removed.deleted_at).toBeTruthy();
    expect(await tagService.listForItem(ja, updated.id)).toEqual([]);
    expect(
      (await libraryService.collectionPage(ja, collection.id)).items,
    ).toEqual([]);
    expect((await libraryService.home(ja)).total).toBe(5);
    await knowledgeService.restore(ja, updated.id);
    expect(await tagService.listForItem(ja, updated.id)).toEqual([]);
    await tagService.attach(ja, updated.id, tag.id);
    await collectionService.addItem(ja, collection.id, updated.id);
    pass(
      "Soft delete cascades link tombstones and excludes counts; explicit restore/relink",
    );
    const extraTag = await tagService.create(ja, {
      name: "漢字 English",
      color: "#B83B36",
    });
    const secondCollection = await collectionService.create(ja, {
      name: "Phase 2.4 QA",
    });
    await tagService.attach(ja, updated.id, extraTag.id);
    await tagService.attach(ja, items[1].id, tag.id);
    await collectionService.addItem(ja, secondCollection.id, updated.id, 50);
    await collectionService.addItem(ja, secondCollection.id, items[1].id, 10);
    const combined = {
      kind: "vocabulary" as const,
      search: "木漏",
      searchMode: "contains" as const,
      tagIds: [tag.id, extraTag.id],
      collectionId: secondCollection.id,
    };
    expect(
      (await knowledgeService.list(ja, combined)).map((row) => row.id),
    ).toEqual([updated.id]);
    expect(await knowledgeService.list(en, combined)).toEqual([]);
    expect((await knowledgeService.list(ja, { tagIds: [tag.id] })).length).toBe(
      2,
    );
    expect(
      (await knowledgeService.list(ja, { tagIds: [tag.id, extraTag.id] }))
        .length,
    ).toBe(1);
    expect(
      await knowledgeService.list(ja, { ...combined, limit: 1, offset: 1 }),
    ).toEqual([]);
    current = b;
    expect(await knowledgeService.list(ja, combined)).toEqual([]);
    current = a;
    pass(
      "Phase 2.4: actual PostgREST inner embeds combine CJK/kind/ALL tags/collection before pagination; workspace/account isolation",
    );
    for (const ascending of [true, false]) {
      const sorted = await knowledgeService.list(ja, {
        sortBy: "created_at",
        ascending,
      });
      for (let i = 1; i < sorted.length; i++)
        expect(
          ascending
            ? sorted[i].created_at >= sorted[i - 1].created_at
            : sorted[i].created_at <= sorted[i - 1].created_at,
        ).toBe(true);
    }
    expect(
      await knowledgeService.list(ja, { sortBy: "updated_at" }),
    ).toHaveLength(6);
    await expect(
      tagService.create(ja, { name: "漢字 English" }),
    ).rejects.toMatchObject({ code: "23505" });
    await tagService.update(ja, extraTag.id, {
      name: "漢字 Travel",
      color: "#D4AD65",
    });
    expect((await tagService.get(ja, extraTag.id)).color).toBe("#D4AD65");
    await expect(
      collectionService.create(ja, { name: "Phase 2.4 QA" }),
    ).rejects.toMatchObject({ code: "23505" });
    await collectionService.update(ja, secondCollection.id, {
      name: "Phase 2.4 QA renamed",
    });
    expect(
      (await libraryService.detail(ja, updated.id)).collections,
    ).toHaveLength(2);
    expect(
      (await libraryService.collectionPage(ja, secondCollection.id)).items.map(
        (row) => row.id,
      ),
    ).toEqual([items[1].id, updated.id]);
    await collectionService.setPosition(ja, secondCollection.id, updated.id, 0);
    expect(
      (await libraryService.collectionPage(ja, secondCollection.id)).items.map(
        (row) => row.id,
      ),
    ).toEqual([updated.id, items[1].id]);
    await tagService.detach(ja, updated.id, extraTag.id);
    expect(await knowledgeService.list(ja, combined)).toEqual([]);
    await tagService.attach(ja, updated.id, extraTag.id);
    await collectionService.removeItem(ja, secondCollection.id, updated.id);
    expect(await knowledgeService.list(ja, combined)).toEqual([]);
    await collectionService.addItem(ja, secondCollection.id, updated.id);
    await tagService.softDelete(ja, extraTag.id);
    await collectionService.softDelete(ja, secondCollection.id);
    await tagService.detach(ja, items[1].id, tag.id);
    expect((await knowledgeService.get(ja, updated.id)).deleted_at).toBeNull();
    expect(await knowledgeService.list(ja, combined)).toEqual([]);
    pass(
      "Phase 2.4: all sort orders; duplicate tags/collections; rename/color; many-to-many; manual positions; detach/relink; soft delete retains knowledge",
    );
    const disposable = await tagService.create(ja, {
      name: "Disposable QA tag",
    });
    await tagService.softDelete(ja, disposable.id);
    await collectionService.update(ja, collection.id, {
      name: collection.name,
      description: "Những điều nhỏ bé đáng nhớ. Chế độ chỉ đọc.",
    });
    const last = await libraryService.home(ja);
    expect(last.total).toBe(6);
    expect(last.recent).toHaveLength(6);
    expect(last.collectionCount).toBe(1);
    pass("Home recent items and exact collection counts");
    const base = await knowledgeService.get(ja, updated.id);
    const payload = {
      kind: base.kind,
      title: base.title,
      meaning: base.meaning,
      notes: base.notes,
      attributes: base.attributes,
    } as KnowledgeInput;
    const winner = await knowledgeService.update(
      ja,
      base.id,
      payload,
      base.updated_at,
    );
    await expect(
      knowledgeService.update(ja, base.id, payload, base.updated_at),
    ).rejects.toMatchObject({ code: "PGRST116" });
    expect((await knowledgeService.get(ja, base.id)).updated_at).toBe(
      winner.updated_at,
    );
    pass(
      "Phase 2.5/2.6: full-precision revision update succeeds; stale editor PATCH is rejected and winner retained",
    );
    await writeFile(
      reportPath,
      JSON.stringify(
        {
          project: fixture.project,
          passed: true,
          checks,
          testUserIds: users,
          workspaceIds: { ja, zh, en },
          itemId: updated.id,
          collectionId: collection.id,
          cleanup:
            "Pending deletion of these two disposable users after Preview visual acceptance.",
        },
        null,
        2,
      ),
    );
  },
  180000,
);
