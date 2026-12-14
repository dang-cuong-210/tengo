import { libraryScope } from "./libraryScope";
import { pages } from "./practiceIndex";

// Read only the columns needed for aggregates. All six requests share one
// verified account and workspace, including subsequent pages.
export async function loadStatistics(account: string, workspace: string) {
  const { client, userId, languageId } = await libraryScope(workspace);
  if (account !== userId) throw Error("Account changed");
  const [items, cards, answers, sessions, topics, tags] = await Promise.all([
    pages((start, size) =>
      client
        .from("knowledge_items")
        .select("id,kind,updated_at", start ? {} : { count: "exact" })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .is("deleted_at", null)
        .order("id")
        .range(start, start + size - 1),
    ),
    pages((start, size) =>
      client
        .from("review_cards")
        .select(
          "id,knowledge_item_id,state,due_at,last_review_at,stability,stability_fast,difficulty,algorithm_version,suspended,content_revision",
          start ? {} : { count: "exact" },
        )
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .order("id")
        .range(start, start + size - 1),
    ),
    pages((start, size) =>
      client
        .from("practice_answers")
        .select(
          "id,knowledge_item_id,session_id,answered_at,response_ms,is_correct",
          start ? {} : { count: "exact" },
        )
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .order("answered_at")
        .order("id")
        .range(start, start + size - 1),
    ),
    pages((start, size) =>
      client
        .from("practice_sessions")
        .select("id,started_at,ended_at,mode", start ? {} : { count: "exact" })
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .order("started_at", { ascending: false })
        .order("id")
        .range(start, start + size - 1),
    ),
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
  return { items, cards, answers, sessions, topics, tags };
}
export type StatisticsData = Awaited<ReturnType<typeof loadStatistics>>;
