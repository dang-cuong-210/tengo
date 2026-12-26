// Exercise service -> actual Supabase SDK -> HTTP boundary. All HTTP responses
// below are local fixtures; database behavior/RLS is tested separately in PGlite.
import { beforeEach, describe, it, expect, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/database.types";
import { knowledgeService } from "./knowledge";
import { tagService } from "./tags";
import { collectionService } from "./collections";
import { duplicateService } from "./duplicates";
import { checkImportDuplicates, createImportBatch } from "./knowledgeImport";
import { saveContentBatch } from "./bulkContent";
import { KnowledgeDuplicateError } from "./libraryScope";
const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock("../lib/supabase/client", () => ({ db: getClient }));
const uid = "11111111-1111-4111-8111-111111111111",
  workspace = "22222222-2222-4222-8222-222222222222",
  id = "33333333-3333-4333-8333-333333333333",
  categoryId = "44444444-4444-4444-8444-444444444444";
const input = {
  kind: "vocabulary" as const,
  title: "語",
  meaning: "word",
  attributes: { reading: "ご" },
};
const common = {
  id,
  user_id: uid,
  language_id: workspace,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
  deleted_at: null,
};
const knowledge = {
  ...common,
  ...input,
  notes: "",
  normalized_title: "語",
  search_vector: "'語':1",
};
type RequestRecord = {
  url: URL;
  method: string;
  body: Record<string, unknown> | null;
  headers: Headers;
};
let client: SupabaseClient<Database>,
  requests: RequestRecord[],
  failure: { status: number; code: string } | null;
beforeEach(async () => {
  requests = [];
  failure = null;
  client = createClient<Database>(
    "https://library.example.test",
    "sb_publishable_local_fixture_only",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (url, init) => {
          const req = {
            url: new URL(String(url)),
            method: init?.method ?? "GET",
            body: init?.body ? JSON.parse(String(init.body)) : null,
            headers: new Headers(init?.headers),
          };
          requests.push(req);
          if (req.url.pathname === "/auth/v1/user")
            return Response.json({
              id: uid,
              aud: "authenticated",
              role: "authenticated",
              email: "test@example.test",
              app_metadata: {},
              user_metadata: {},
              created_at: common.created_at,
            });
          if (failure)
            return Response.json(
              { code: failure.code, message: "fixture failure" },
              { status: failure.status },
            );
          if (req.url.pathname.includes("/rpc/"))
            return Response.json(req.body?.p_title === "新規" ? [] : [knowledge]);
          if (req.method === "POST" && Array.isArray(req.body))
            return Response.json(req.body.map((row) => ({ ...knowledge, ...row })));
          const table = req.url.pathname.split("/").at(-1);
          if (req.method === "HEAD")
            return new Response(null, {
              status: 200,
              headers: {
                "content-range": `*/${table === "collections" ? 12 : req.url.searchParams.get("kind") === "eq.vocabulary" ? 135 : 0}`,
              },
            });
          const entity =
            table === "knowledge_items"
              ? knowledge
              : table === "tags"
                ? { ...common, name: "N5", color: null, normalized_name: "n5" }
                : table === "collections"
                  ? {
                      ...common,
                      name: "Beginner",
                      description: "",
                      sort_order: 0,
                      normalized_name: "beginner",
                    }
                  : table === "knowledge_tags"
                    ? { ...common, knowledge_item_id: id, tag_id: categoryId }
                    : {
                        ...common,
                        knowledge_item_id: id,
                        collection_id: categoryId,
                        position: 0,
                      };
          const result = { ...entity, ...(req.body ?? {}) };
          return Response.json(
            req.headers.get("accept")?.includes("object") ? result : [result],
          );
        },
      },
    },
  );
  const encode = (v: object) =>
    btoa(JSON.stringify(v))
      .replaceAll("=", "")
      .replaceAll("+", "-")
      .replaceAll("/", "_");
  await client.auth.setSession({
    access_token: `${encode({ alg: "HS256" })}.${encode({ sub: uid, exp: Math.floor(Date.now() / 1000) + 3600, aud: "authenticated" })}.fixture`,
    refresh_token: "fixture-only",
  });
  requests = [];
  getClient.mockReturnValue(client);
});
const rest = () =>
  requests.filter((r) => r.url.pathname.startsWith("/rest/v1/"));
const scoped = (r: RequestRecord) => {
  expect(r.url.searchParams.get("user_id")).toBe("eq." + uid);
  expect(r.url.searchParams.get("language_id")).toBe("eq." + workspace);
};
describe("knowledge services at the HTTP boundary", () => {
  it("saves and removes favorites using only scoped metadata; favorite view includes remembered items", async () => {
    await knowledgeService.setFavorite(workspace, id, true);
    await knowledgeService.setFavorite(workspace, id, false);
    await knowledgeService.list(workspace, { favorite: true, limit: 30 });
    await knowledgeService.list(workspace, { favorite: true, memorized: true });
    await knowledgeService.list(workspace);
    const [save, remove, favorites, both, ordinary] = rest();
    for (const req of rest()) scoped(req);
    expect(save.body).toEqual({ favorite_at: expect.any(String) });
    expect(remove.body).toEqual({ favorite_at: null });
    expect(save.url.searchParams.get("deleted_at")).toBe("is.null");
    expect(save.url.searchParams.get("id")).toBe("eq." + id);
    expect(favorites.url.searchParams.get("favorite_at")).toBe("not.is.null");
    expect(favorites.url.searchParams.get("memorized_at")).toBeNull();
    expect(both.url.searchParams.get("memorized_at")).toBe("not.is.null");
    expect(ordinary.url.searchParams.get("memorized_at")).toBe("is.null");
    expect(ordinary.url.searchParams.get("favorite_at")).toBeNull();
  });

  it("includes remembered records only when explicitly requested for export", async () => {
    await knowledgeService.list(workspace, { includeMemorized: true });
    await knowledgeService.list(workspace, { includeMemorized: true, memorized: true });
    await knowledgeService.list(workspace);
    const [all, remembered, ordinary] = rest();
    for (const req of rest()) { scoped(req); expect(req.method).toBe("GET"); expect(req.url.searchParams.get("deleted_at")).toBe("is.null"); }
    expect(all.url.searchParams.get("memorized_at")).toBeNull();
    expect(remembered.url.searchParams.get("memorized_at")).toBe("not.is.null");
    expect(ordinary.url.searchParams.get("memorized_at")).toBe("is.null");
  });

  it("conditions editor writes on the original server revision without dropping ownership guards", async () => {
    const version = "2026-12-09T01:02:03.123456+00:00";
    await knowledgeService.update(workspace, id, input, version);
    const req = rest()[0];
    scoped(req);
    expect(req.url.searchParams.get("updated_at")).toBe(`eq.${version}`);
    expect(req.url.searchParams.get("deleted_at")).toBe("is.null");
    failure = { status: 406, code: "PGRST116" };
    await expect(
      knowledgeService.update(workspace, id, input, version),
    ).rejects.toMatchObject({ code: "PGRST116" });
  });
  it("combines CJK, kind, all tags and collection with server pagination and stable ascending ordering", async () => {
    await knowledgeService.list(workspace, {
      search: "漢字",
      searchMode: "contains",
      kind: "kanji",
      tagIds: [id, categoryId, id],
      collectionId: categoryId,
      sortBy: "created_at",
      ascending: true,
      limit: 30,
      offset: 90,
    });
    const req = rest()[0],
      q = req.url.searchParams;
    scoped(req);
    expect(q.get("select")).toBe(
      "*,filter_tag_0:knowledge_tags!inner(),filter_tag_1:knowledge_tags!inner(),filter_collection:collection_items!inner()",
    );
    for (const alias of ["filter_tag_0", "filter_tag_1", "filter_collection"]) {
      expect(q.get(`${alias}.deleted_at`)).toBe("is.null");
      expect(q.get(`${alias}.user_id`)).toBe(`eq.${uid}`);
      expect(q.get(`${alias}.language_id`)).toBe(`eq.${workspace}`);
    }
    expect(q.get("filter_tag_0.tag_id")).toBe(`eq.${id}`);
    expect(q.get("filter_tag_1.tag_id")).toBe(`eq.${categoryId}`);
    expect(q.get("filter_collection.collection_id")).toBe(`eq.${categoryId}`);
    expect(q.get("order")).toBe("created_at.asc,id.asc");
    expect(q.get("offset")).toBe("90");
    expect(q.get("limit")).toBe("30");
    expect(q.get("or")).toContain("漢字");
  });
  it("filters missing classification before pagination with nested active parents", async () => {
    await knowledgeService.list(workspace, {
      missingClassification: "both",
      kind: "vocabulary",
      offset: 30,
      limit: 30,
    });
    await knowledgeService.list(workspace, { missingClassification: "level" });
    await knowledgeService.list(workspace, { missingClassification: "topic" });
    await knowledgeService.list(workspace, {
      missingClassification: "either",
      search: "漢字",
      searchMode: "contains",
    });
    const [both, level, topic, either] = rest();
    for (const req of rest()) {
      scoped(req);
      expect(req.method).toBe("GET");
      expect(req.url.searchParams.get("deleted_at")).toBe("is.null");
    }
    const params = both.url.searchParams;
    expect(params.get("select")).toContain("classification_level:knowledge_tags(tags!inner(id))");
    expect(params.get("select")).toContain("classification_topic:collection_items(collections!inner(id))");
    for (const alias of ["classification_level", "classification_topic"]) {
      expect(params.get(alias)).toBe("is.null");
      expect(params.get(alias + ".user_id")).toBe("eq." + uid);
      expect(params.get(alias + ".language_id")).toBe("eq." + workspace);
      expect(params.get(alias + ".deleted_at")).toBe("is.null");
    }
    expect(params.get("classification_level.tags.deleted_at")).toBe("is.null");
    expect(params.get("classification_level.tags.normalized_name")).toContain("match.^(n[1-5]");
    expect(params.get("classification_topic.collections.deleted_at")).toBe("is.null");
    expect(params.get("offset")).toBe("30");
    expect(params.get("limit")).toBe("30");
    expect(level.url.searchParams.has("classification_topic")).toBe(false);
    expect(topic.url.searchParams.has("classification_level")).toBe(false);
    expect(either.url.searchParams.get("classification_level")).toBeNull();
    expect(either.url.searchParams.get("classification_topic")).toBeNull();
    const logic = either.url.searchParams.get("or");
    expect(logic).toContain("and(or(classification_level.is.null,classification_topic.is.null),or(");
    expect(logic).toContain("漢字");
  });
  it("rejects invalid relationship filters before any network request", async () => {
    await expect(
      knowledgeService.list(workspace, { tagIds: ["invalid"] }),
    ).rejects.toBeDefined();
    await expect(
      knowledgeService.list(workspace, { collectionId: "invalid" }),
    ).rejects.toBeDefined();
    await expect(
      knowledgeService.list(workspace, { tagIds: Array(11).fill(id) }),
    ).rejects.toBeDefined();
    await expect(
      knowledgeService.list(workspace, { missingClassification: "invalid" as never }),
    ).rejects.toBeDefined();
    expect(requests).toHaveLength(0);
  });
  it("counts all active rows independently of page limits and scopes every request", async () => {
    expect(await knowledgeService.counts(workspace)).toEqual({
      vocabulary: 135,
      grammar: 0,
      kanji: 0,
      hanzi: 0,
      phrase: 0,
      note: 0,
    });
    expect(await collectionService.count(workspace)).toBe(12);
    for (const req of rest()) {
      scoped(req);
      expect(req.method).toBe("HEAD");
      expect(req.headers.get("prefer")).toContain("count=exact");
      expect(req.url.searchParams.get("deleted_at")).toBe("is.null");
    }
  });
  it("reads related parents in bounded owner/workspace-scoped batches", async () => {
    await knowledgeService.getMany(workspace, [id]);
    await tagService.getMany(workspace, [id]);
    await collectionService.getMany(workspace, [id]);
    await collectionService.listForItem(workspace, id);
    for (const req of rest()) scoped(req);
    expect(rest()[0].url.searchParams.get("id")).toBe(`in.(${id})`);
    await expect(
      knowledgeService.getMany(
        workspace,
        Array.from({ length: 101 }, () => id),
      ),
    ).rejects.toBeDefined();
  });
  it("uses literal quoted substring queries and creation-time ordering for Library", async () => {
    await knowledgeService.list(workspace, {
      search: '日本 (a), "b" \\ .*',
      searchMode: "contains",
      sortBy: "created_at",
    });
    const query = rest()[0].url.searchParams;
    expect(query.get("or")).toContain("attributes->>reading.imatch.");
    expect(query.get("or")).toContain("日本");
    expect(query.get("or")).toContain("\\\\(");
    expect(query.get("search_vector")).toBeNull();
    expect(query.get("order")).toBe("created_at.desc,id.asc");
    scoped(rest()[0]);
  });
  it("creates only validated fields, deriving ownership from the authenticated user", async () => {
    const row = await knowledgeService.create(workspace, input);
    expect(row.kind).toBe("vocabulary");
    const req = rest()[0];
    expect(req.method).toBe("POST");
    expect(req.body).toMatchObject({
      user_id: uid,
      language_id: workspace,
      title: "語",
    });
    expect(req.body).not.toHaveProperty("normalized_title");
  });
  it("rejects invalid payloads and IDs before sending any request", async () => {
    await expect(
      knowledgeService.create(workspace, {
        ...input,
        user_id: "spoof",
      } as never),
    ).rejects.toThrow();
    await expect(knowledgeService.get("not-a-uuid", id)).rejects.toThrow();
    expect(requests).toHaveLength(0);
  });
  it("filters search, kind, pagination and live records within the user/workspace", async () => {
    await knowledgeService.list(workspace, {
      kind: "vocabulary",
      search: "cat",
      offset: 5,
      limit: 10,
    });
    const req = rest()[0];
    scoped(req);
    expect(req.url.searchParams.get("deleted_at")).toBe("is.null");
    expect(req.url.searchParams.get("kind")).toBe("eq.vocabulary");
    expect(req.url.searchParams.get("search_vector")).toBe("wfts(simple).cat");
    expect(req.url.searchParams.get("offset")).toBe("5");
    expect(req.url.searchParams.get("limit")).toBe("10");
  });
  it("scopes get/update/delete/restore and never sends hard DELETE", async () => {
    await knowledgeService.get(workspace, id);
    await knowledgeService.update(workspace, id, {
      ...input,
      title: "New title",
    });
    await knowledgeService.softDelete(workspace, id);
    await knowledgeService.restore(workspace, id);
    for (const req of rest()) {
      scoped(req);
      expect(req.url.searchParams.get("id")).toBe("eq." + id);
      expect(req.method).not.toBe("DELETE");
    }
    expect(rest()[2].body?.deleted_at).toEqual(expect.any(String));
    expect(rest()[3].body?.deleted_at).toBeNull();
    expect(rest()[3].url.searchParams.get("deleted_at")).toBe("not.is.null");
  });
  it("translates a race-time unique violation and preserves security failures", async () => {
    failure = { status: 409, code: "23505" };
    await expect(
      knowledgeService.create(workspace, input),
    ).rejects.toBeInstanceOf(KnowledgeDuplicateError);
    failure = { status: 403, code: "42501" };
    await expect(knowledgeService.get(workspace, id)).rejects.toMatchObject({
      code: "42501",
    });
  });
  it("uses the authoritative duplicate RPC with workspace, kind, title and exclusion", async () => {
    expect(
      await duplicateService.find(workspace, {
        kind: "vocabulary",
        title: "ＴＥＳＴ",
        excludeId: id,
      }),
    ).toHaveLength(1);
    expect(rest()[0].url.pathname).toBe(
      "/rest/v1/rpc/find_knowledge_duplicates",
    );
    expect(rest()[0].body).toEqual({
      p_language_id: workspace,
      p_kind: "vocabulary",
      p_title: "ＴＥＳＴ",
      p_exclude_id: id,
    });
  });
  it("does not access personal tables when no authenticated user exists", async () => {
    await client.auth.signOut({ scope: "local" });
    requests = [];
    await expect(knowledgeService.list(workspace)).rejects.toBeDefined();
    expect(rest()).toHaveLength(0);
  });
  it("supports owner-scoped category CRUD, tombstones and restore", async () => {
    for (const service of [tagService, collectionService]) {
      await service.create(workspace, { name: "Category" });
      await service.get(workspace, id);
      await service.list(workspace);
      await service.update(workspace, id, { name: "Changed" });
      await service.softDelete(workspace, id);
      await service.restore(workspace, id);
    }
    for (const req of rest()) {
      if (req.method === "POST")
        expect(req.body).toMatchObject({
          user_id: uid,
          language_id: workspace,
        });
      else scoped(req);
      expect(req.method).not.toBe("DELETE");
    }
  });
  it("scopes tag and ordered collection relationships and supports history reads", async () => {
    await tagService.attach(workspace, id, categoryId);
    await tagService.detach(workspace, id, categoryId);
    await tagService.listForItem(workspace, id, { includeDeleted: true });
    await collectionService.addItem(workspace, categoryId, id, 3);
    await collectionService.setPosition(workspace, categoryId, id, 4);
    await collectionService.removeItem(workspace, categoryId, id);
    await collectionService.listItems(workspace, categoryId);
    for (const req of rest()) {
      if (req.method === "POST")
        expect(req.body).toMatchObject({
          user_id: uid,
          language_id: workspace,
          knowledge_item_id: id,
        });
      else scoped(req);
    }
    expect(rest()[2].url.searchParams.has("deleted_at")).toBe(false);
    expect(rest()[3].body?.position).toBe(3);
    expect(rest()[4].body?.position).toBe(4);
    expect(rest()[6].url.searchParams.get("order")).toBe("position.asc,id.asc");
  });
});

describe("batch knowledge import", () => {
  it("checks canonical duplicates and inserts new items in one scoped request", async () => {
    const fresh = { ...input, title: "新規" };
    expect(await checkImportDuplicates(workspace, [input, fresh])).toEqual([true, false]);
    for (const req of rest()) expect(req.body).toMatchObject({ p_language_id: workspace, p_kind: "vocabulary" });
    requests = [];
    expect(await createImportBatch(workspace, [fresh, { ...input, title: "猫" }])).toBe(2);
    expect(rest()).toHaveLength(1);
    expect(rest()[0].method).toBe("POST");
    expect(rest()[0].body).toEqual([
      expect.objectContaining({ title: "新規", user_id: uid, language_id: workspace }),
      expect.objectContaining({ title: "猫", user_id: uid, language_id: workspace }),
    ]);
  });
  it("rejects a concurrent unique conflict without retrying or overwriting", async () => {
    failure = { status: 409, code: "23505" };
    await expect(createImportBatch(workspace, [input])).rejects.toMatchObject({ code: "23505" });
    expect(rest()).toHaveLength(1);
    expect(rest()[0].method).toBe("POST");
  });
});

describe("bulk content changes", () => {
  const revision = "2026-12-09T01:02:03.123456+00:00";
  const otherId = "55555555-5555-4555-8555-555555555555";
  it("uses separate owner/workspace/revision-guarded PATCHes", async () => {
    const outcome = await saveContentBatch(workspace, [
      { id, input: { ...input, meaning: "new meaning", notes: "" }, updatedAt: revision },
      { id: otherId, input: { ...input, title: "猫", notes: "" }, updatedAt: revision },
    ]);
    expect(outcome.map(row => row.status)).toEqual(["saved", "saved"]);
    expect(rest()).toHaveLength(2);
    for (const req of rest()) {
      scoped(req);
      expect(req.method).toBe("PATCH");
      expect(req.url.searchParams.get("updated_at")).toBe("eq." + revision);
      expect(req.url.searchParams.get("deleted_at")).toBe("is.null");
      expect(req.body).not.toHaveProperty("favorite_at");
      expect(req.body).not.toHaveProperty("memorized_at");
    }
  });
  it("rejects invalid revisions before writing, and never retries a conflict", async () => {
    await expect(saveContentBatch(workspace, [{ id, input: { ...input, notes: "" }, updatedAt: "" }])).rejects.toThrow();
    expect(rest()).toHaveLength(0);
    failure = { status: 406, code: "PGRST116" };
    const outcome = await saveContentBatch(workspace, [{ id, input: { ...input, notes: "" }, updatedAt: revision }]);
    expect(outcome[0]).toMatchObject({ status: "failed", message: expect.stringContaining("thay đổi") });
    expect(rest()).toHaveLength(1);
  });
  it("does not send remaining writes when the editor scope closes", async () => {
    const edit = { id, input: { ...input, notes: "" }, updatedAt: revision };
    let checked = false;
    const outcome = await saveContentBatch(workspace, [edit, { ...edit, id: otherId }], () => {
      const allow = !checked;
      checked = true;
      return allow;
    });
    expect(outcome.map(row => row.status)).toEqual(["saved", "skipped"]);
    expect(rest()).toHaveLength(1);
  });
});
