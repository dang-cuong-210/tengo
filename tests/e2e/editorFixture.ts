// Stateful HTTP fixture only. Hosted RLS is verified separately with real JWTs.
import type { Page } from "@playwright/test";
import { fixture, uid, jaId } from "./fixture";
import {
  knowledgeInputSchema,
  type KnowledgeInput,
} from "../../src/lib/validation/knowledge";
import type { KnowledgeItemRow } from "../../src/types/knowledge";
import type { Json } from "../../src/lib/supabase/database.types";
const canonical = (value: string) =>
  value.normalize("NFKC").toLowerCase().trim().replace(/\s+/g, " ");
export async function editorFixture(
  page: Page,
  {
    seed = [],
    accountId = uid,
  }: { seed?: KnowledgeInput[]; accountId?: string } = {},
) {
  const foundation = await fixture(page, { accountId }),
    rows: KnowledgeItemRow[] = [],
    requests: {
      url: URL;
      method: string;
      body: Record<string, unknown> | null;
    }[] = [];
  let failWrite: string | undefined,
    holdDuplicate = false,
    beforePatch: (() => void) | undefined;
  const duplicateWaiters: (() => void)[] = [];
  function record(input: KnowledgeInput, languageId = jaId): KnowledgeItemRow {
    const parsed = knowledgeInputSchema.parse(input);
    return {
      ...parsed,
      attributes: parsed.attributes as Json,
      id: crypto.randomUUID(),
      user_id: accountId,
      language_id: languageId,
      created_at: new Date(
        Date.UTC(2026, 11, 8, 0, 0, rows.length),
      ).toISOString(),
      updated_at: new Date().toISOString(),
      deleted_at: null,
    memorized_at: null,
      favorite_at: null,
      normalized_title: canonical(parsed.title),
      search_vector: "",
    };
  }
  for (const input of seed) rows.push(record(input));
  await page.route("http://127.0.0.1:54321/rest/v1/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url()),
      method = request.method(),
      body = request.postDataJSON() as Record<string, unknown> | null,
      table = url.pathname.split("/").at(-1)!;
    if (
      ![
        "knowledge_items",
        "tags",
        "knowledge_tags",
        "collections",
        "collection_items",
        "find_knowledge_duplicates",
      ].includes(table)
    ) {
      await route.fallback();
      return;
    }
    requests.push({ url, method, body });
    const headers = {
      "X-Supabase-Api-Version": "2024-01-01",
      "Access-Control-Expose-Headers": "X-Supabase-Api-Version,Content-Range",
      "Content-Range": "*/0",
    };
    const respondError = async (code: string) =>
      route.fulfill({
        status: code === "42501" ? 403 : 409,
        json: {
          code,
          message: "private database detail must not appear in UI",
        },
        headers,
      });
    if (table === "find_knowledge_duplicates") {
      if (holdDuplicate)
        await new Promise<void>((resolve) => {
          duplicateWaiters.push(resolve);
        });
      await route.fulfill({
        status: 200,
        json: rows.filter(
          (row) =>
            row.user_id === accountId &&
            row.language_id === body?.p_language_id &&
            row.kind === body?.p_kind &&
            row.normalized_title === canonical(String(body?.p_title)) &&
            row.id !== body?.p_exclude_id &&
            !row.deleted_at,
        ),
        headers,
      });
      return;
    }
    if (table !== "knowledge_items") {
      await route.fulfill({ status: 200, json: [], headers });
      return;
    }
    function matches(row: KnowledgeItemRow) {
      return [...url.searchParams].every(([key, value]) => {
        if (value.startsWith("eq."))
          return String(row[key as keyof KnowledgeItemRow]) === value.slice(3);
        if (key === "favorite_at")
          return value === "is.null" ? row.favorite_at === null : row.favorite_at !== null;
        if (key === "memorized_at")
          return value === "is.null" ? row.memorized_at === null : row.memorized_at !== null;
        if (key === "deleted_at")
          return value === "is.null"
            ? row.deleted_at === null
            : row.deleted_at !== null;
        if (key === "id" && value.startsWith("in."))
          return value.slice(4, -1).split(",").includes(row.id);
        return true;
      });
    }
    if (method === "PATCH" && beforePatch) {
      const apply = beforePatch;
      beforePatch = undefined;
      apply();
    }
    let data = rows.filter(matches);
    if (["POST", "PATCH"].includes(method)) {
      if (failWrite) {
        await respondError(failWrite);
        return;
      }
      if (method === "POST") {
        if (
          body?.user_id !== accountId ||
          !foundation.languages.some(
            (language) => language.id === body?.language_id,
          )
        ) {
          await respondError("42501");
          return;
        }
        const parsed = knowledgeInputSchema.parse({
          kind: body.kind,
          title: body.title,
          meaning: body.meaning,
          notes: body.notes,
          attributes: body.attributes,
        });
        const row = record(parsed, String(body.language_id));
        rows.push(row);
        data = [row];
      } else
        for (const row of data) {
          Object.assign(row, body, Object.keys(body ?? {}).every((key) => (key === "memorized_at" || key === "favorite_at")) ? {} : { updated_at: new Date().toISOString() });
          row.normalized_title = canonical(row.title);
        }
    }
    data = data
      .filter((row) => row.user_id === accountId)
      .sort(
        (a, b) =>
          b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id),
      );
    headers["Content-Range"] =
      `0-${Math.max(0, data.length - 1)}/${data.length}`;
    const offset = Number(url.searchParams.get("offset") ?? 0),
      limit = Number(url.searchParams.get("limit") ?? 100);
    data = data.slice(offset, offset + limit);
    if (request.headers().accept?.includes("object")) {
      if (!data.length) {
        await route.fulfill({
          status: 406,
          json: { code: "PGRST116", message: "No rows" },
          headers,
        });
        return;
      }
      await route.fulfill({ status: 200, json: data[0], headers });
      return;
    }
    await route.fulfill({ status: 200, json: data, headers });
  });
  return {
    ...foundation,
    rows,
    beforeNextPatch: (apply: () => void) => {
      beforePatch = apply;
    },
    requests,
    failWrites: (code?: string) => {
      failWrite = code;
    },
    holdDuplicate: () => {
      holdDuplicate = true;
    },
    releaseDuplicate: () => {
      holdDuplicate = false;
      duplicateWaiters.splice(0).forEach((resolve) => resolve());
    },
  };
}
