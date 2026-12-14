import { libraryScope } from "./libraryScope";
import { pages } from "./practiceIndex";

export async function metadata(account: string, workspace: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  if (account !== userId) throw Error("Account changed");
  const [topics, tags] = await Promise.all([
    pages((start, size) =>
      client
        .from("collections")
        .select("id,name", start ? {} : { count: "exact" })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .is("deleted_at", null)
        .order("name")
        .order("id")
        .range(start, start + size - 1),
    ),
    pages((start, size) =>
      client
        .from("tags")
        .select("id,name", start ? {} : { count: "exact" })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .is("deleted_at", null)
        .order("name")
        .order("id")
        .range(start, start + size - 1),
    ),
  ]);
  return { topics, tags };
}

import { z } from "zod";
const n = z.number().int().nonnegative();
const counts = z.record(z.string(), n);
const history = z.object({
  sessions: n,
  history: z.array(
    z.object({
      id: z.string(),
      mode: z.enum(["manual", "fsrs"]),
      started_at: z.string(),
      ended_at: z.string().nullable(),
      count: n,
      correct: n,
      ms: n,
    }),
  ),
});
const summary = history.extend({
  today: z.iso.date(),
  timezone: z.string(),
  account: z.string(),
  workspace: z.string(),
  total: n,
  learned: n,
  due: n,
  correct: n,
  ms: n,
  days: counts,
  kinds: counts,
  forecast: counts,
  distribution: z.array(n).length(4),
  memory: z.array(z.tuple([z.number(), z.number(), z.number(), z.number(), n])),
});
export type Summary = z.infer<typeof summary>;
export type Scope = {
  user: string;
  id: string;
  zone: string;
  kind?: string;
  topic?: string;
  level?: string;
};
async function request({ user, id, kind, topic, level }: Scope, page: number) {
  const { client, userId, languageId } = await libraryScope(id);
  if (user !== userId) throw Error("Account changed");
  const { data, error } = await client.rpc("statistics_summary", {
    p_language_id: languageId,
    p_kind: kind || null,
    p_topic: topic || null,
    p_level: level || null,
    p_page: page,
  });
  if (error) throw error;
  return data;
}
export async function summaryFor(scope: Scope) {
  const data = summary.parse(await request(scope, 0));
  if (
    data.account !== scope.user ||
    data.workspace !== scope.id ||
    data.timezone !== scope.zone
  )
    throw Error("Workspace changed");
  return data;
}
export async function historyFor(scope: Scope, page: number) {
  return history.parse(await request(scope, page));
}
