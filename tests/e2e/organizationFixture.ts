import type { Page } from "@playwright/test";
import { fixture, uid, jaId, enId } from "./fixture";
type Row = Record<string, unknown> & {
  id: string;
  user_id: string;
  language_id: string;
  deleted_at: string | null;
};
export async function organizationFixture(page: Page) {
  const foundation = await fixture(page);
  const tables: Record<string, Row[]> = {
    knowledge_items: [],
    tags: [],
    collections: [],
    knowledge_tags: [],
    collection_items: [],
  };
  const common = (languageId = jaId) => ({
    id: crypto.randomUUID(),
    user_id: uid,
    language_id: languageId,
    deleted_at: null,
    created_at: "2026-12-08T00:00:00Z",
    updated_at: "2026-12-08T00:00:00Z",
  });
  const canonical = (value: unknown) =>
    String(value).normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  const item = (
    title: string,
    meaning: string,
    day: number,
    languageId = jaId,
  ): Row => ({
    ...common(languageId),
    title,
    meaning,
    notes: "",
    kind: "vocabulary",
    memorized_at: null,
    favorite_at: null,
    attributes: { reading: title },
    normalized_title: canonical(title),
    search_vector: "",
    created_at: `2026-12-0${day}T00:00:00Z`,
    updated_at: `2026-12-0${10 - day}T00:00:00Z`,
  });
  tables.knowledge_items.push(
    item("漢字 日本", "chữ Hán", 1),
    item("中文 學", "tiếng Trung", 2),
    item("English", "tiếng Anh", 3),
    item("Private workspace", "hidden", 4, enId),
  );
  const first = tables.knowledge_items[0];
  const tag = {
    ...common(),
    name: "N5",
    normalized_name: "n5",
    color: "#B83B36",
  };
  const tag2 = {
    ...common(),
    name: "漢字",
    normalized_name: "漢字",
    color: "#356B53",
  };
  tables.tags.push(tag, tag2);
  const collection = {
    ...common(),
    name: "Nhật ngữ",
    normalized_name: "nhật ngữ",
    description: "",
    sort_order: 0,
  };
  const collection2 = {
    ...common(),
    name: "Ôn tập",
    normalized_name: "ôn tập",
    description: "",
    sort_order: 0,
  };
  tables.collections.push(collection, collection2);
  for (const t of [tag, tag2])
    tables.knowledge_tags.push({
      ...common(),
      knowledge_item_id: first.id,
      tag_id: t.id,
    });
  tables.collection_items.push(
    {
      ...common(),
      knowledge_item_id: first.id,
      collection_id: collection.id,
      position: 0,
    },
    {
      ...common(),
      knowledge_item_id: tables.knowledge_items[1].id,
      collection_id: collection.id,
      position: 1,
    },
  );
  let failure: string | undefined;
  const requests: {
    url: URL;
    method: string;
    body: Record<string, unknown> | null;
  }[] = [];
  await page.route("http://127.0.0.1:54321/rest/v1/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      table = url.pathname.split("/").at(-1)!;
    if (!(table in tables)) return route.fallback();
    const method = req.method(),
      body = req.postDataJSON() as Record<string, unknown> | null;
    requests.push({ url, method, body });
    const fail = (code: string) =>
      route.fulfill({
        status: code === "42501" ? 403 : 409,
        json: { code, message: "private internal error" },
      });
    const matches = (row: Row) =>
      row.user_id === uid &&
      [...url.searchParams].every(([key, value]) => {
        if (key.includes(".")) return true;
        if (value.startsWith("eq.")) return String(row[key]) === value.slice(3);
        if (["deleted_at", "memorized_at", "favorite_at"].includes(key)) {
          if (value === "is.null") return row[key] == null;
          if (value === "not.is.null") return row[key] != null;
        }
        if (value.startsWith("in."))
          return value.slice(4, -1).split(",").includes(String(row[key]));
        return true;
      });
    let data = tables[table].filter(matches);
    if (method === "POST" || method === "PATCH") {
      if (failure) return fail(failure);
      if (
        body?.name &&
        tables[table].some(
          (row) =>
            !row.deleted_at &&
            row.language_id ===
              (body.language_id ??
                url.searchParams.get("language_id")?.slice(3)) &&
            (method === "POST" || row.id !== data[0]?.id) &&
            canonical(row.name) === canonical(body.name),
        )
      )
        return fail("23505");
      if (method === "POST") {
        const payloads:Record<string,unknown>[] = Array.isArray(body) ? body : body ? [body] : [];
        if (!payloads.length || payloads.some(value =>
          value.user_id !== uid || !foundation.languages.some(row => row.id === value.language_id)
        )) return fail("42501");
        const pending = payloads.map(value => {
          const row = { ...common(String(value.language_id)), ...value } as Row;
          if (row.name) row.normalized_name = canonical(row.name);
          if (row.title) row.normalized_title = canonical(row.title);
          return row;
        });
        if (pending.some((row,index) => [...tables[table], ...pending.slice(0,index)].some(other => {
          if (other.id===row.id) return true;
          if (other.deleted_at || other.language_id!==row.language_id || other.user_id!==row.user_id) return false;
          if (row.normalized_name) return row.normalized_name===other.normalized_name;
          if (table==="knowledge_items") return row.kind===other.kind && row.normalized_title===other.normalized_title;
          if (table==="knowledge_tags") return row.knowledge_item_id===other.knowledge_item_id && row.tag_id===other.tag_id;
          if (table==="collection_items") return row.knowledge_item_id===other.knowledge_item_id && row.collection_id===other.collection_id;
          return false;
        }))) return fail("23505");
        tables[table].push(...pending);
        data = pending;
      } else
        for (const row of data) {
          Object.assign(row, body, { updated_at: new Date().toISOString() });
          if (body?.deleted_at && ["tags", "collections"].includes(table)) {
            const links =
                tables[
                  table === "tags" ? "knowledge_tags" : "collection_items"
                ],
              key = table === "tags" ? "tag_id" : "collection_id";
            links
              .filter((link) => link[key] === row.id)
              .forEach((link) => {
                link.deleted_at = String(body.deleted_at);
              });
          }
        }
    }
    if (table === "knowledge_items") {
      for (const [key, value] of url.searchParams)
        if (/^filter_.*\.(tag_id|collection_id)$/.test(key)) {
          const isTag = key.includes("tag_id"),
            links = tables[isTag ? "knowledge_tags" : "collection_items"];
          data = data.filter((row) =>
            links.some(
              (link) =>
                !link.deleted_at &&
                link.language_id === row.language_id &&
                link.user_id === row.user_id &&
                link.knowledge_item_id === row.id &&
                link[isTag ? "tag_id" : "collection_id"] === value.slice(3),
            ),
          );
        }
      const missingLevel = url.searchParams.get("classification_level") === "is.null";
      const missingTopic = url.searchParams.get("classification_topic") === "is.null";
      const missingEither = url.searchParams.get("or")?.includes(
        "classification_level.is.null,classification_topic.is.null",
      );
      if (missingLevel || missingTopic || missingEither)
        data = data.filter((row) => {
          const owns = (relation: Row) =>
            !relation.deleted_at &&
            relation.user_id === row.user_id &&
            relation.language_id === row.language_id;
          const hasLevel = tables.knowledge_tags.some(
            (link) =>
              owns(link) &&
              link.knowledge_item_id === row.id &&
              tables.tags.some(
                (tag) =>
                  owns(tag) &&
                  tag.id === link.tag_id &&
                  /^(n[1-5]|hsk\s*[1-9]|[abc][12]|level\s*:\s*\S.*)$/i.test(
                    String(tag.normalized_name),
                  ),
              ),
          );
          const hasTopic = tables.collection_items.some(
            (link) =>
              owns(link) &&
              link.knowledge_item_id === row.id &&
              tables.collections.some(
                (topic) => owns(topic) && topic.id === link.collection_id,
              ),
          );
          return (
            (!missingLevel || !hasLevel) &&
            (!missingTopic || !hasTopic) &&
            (!missingEither || !hasLevel || !hasTopic)
          );
        });
      const search = url.searchParams
        .get("or")
        ?.match(/imatch\."([^"\\]*)"/)?.[1];
      if (search)
        data = data.filter((row) =>
          JSON.stringify([row.title, row.meaning, row.notes, row.attributes])
            .toLowerCase()
            .includes(search.toLowerCase()),
        );
    }
    const orders = (url.searchParams.get("order") ?? "id.asc").split(",");
    data.sort((a, b) => {
      for (const spec of orders) {
        const [key, dir] = spec.split(".");
        const x =
          typeof a[key] === "number"
            ? Number(a[key]) - Number(b[key])
            : String(a[key]).localeCompare(String(b[key]));
        if (x) return dir === "desc" ? -x : x;
      }
      return 0;
    });
    const total = data.length,
      offset = Number(url.searchParams.get("offset") ?? 0),
      limit = Number(url.searchParams.get("limit") ?? 100);
    data = data.slice(offset, offset + limit);
    const headers = {
      "Content-Range": `0-${Math.max(0, total - 1)}/${total}`,
      "Access-Control-Expose-Headers": "Content-Range",
    };
    if (method === "HEAD")
      return route.fulfill({ status: 200, body: "", headers });
    if (req.headers().accept?.includes("object"))
      return data.length
        ? route.fulfill({ status: 200, json: data[0], headers })
        : route.fulfill({ status: 406, json: { code: "PGRST116" }, headers });
    return route.fulfill({ status: 200, json: data, headers });
  });
  return {
    ...foundation,
    tables,
    first,
    tag,
    tag2,
    collection,
    collection2,
    requests,
    failWrites: (code?: string) => {
      failure = code;
    },
  };
}
