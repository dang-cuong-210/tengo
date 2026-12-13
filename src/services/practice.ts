import { z } from "zod";
import { libraryScope, result } from "./libraryScope";
import {
  reviewRequestSchema,
  type ReviewRequest,
} from "../lib/validation/practice";
import type { Json } from "../lib/supabase/database.types";
import type {
  PracticeAnswer,
  PracticeQueue,
  PracticeSession,
  ReviewCard,
  ReviewDirection,
  ReviewLog,
  PracticeMode,
} from "../types/practice";

const id = z.uuid();
async function command<T>(
  workspaceId: string,
  name: string,
  payload: Json,
): Promise<T> {
  const { client, languageId } = await libraryScope(workspaceId);
  return result(
    await client.rpc("practice_command", {
      p_command: name,
      p_language_id: languageId,
      p_payload: payload,
    }),
  ) as T;
}
export const practiceService = {
  async ensureCard(
    workspaceId: string,
    knowledgeId: string,
    direction: ReviewDirection,
  ) {
    return command<ReviewCard>(workspaceId, "ensure_card", {
      knowledge_item_id: id.parse(knowledgeId),
      direction: z.enum(["forward", "reverse"]).parse(direction),
    });
  },
  async refreshCard(
    workspaceId: string,
    cardId: string,
    contentRevision: string,
  ) {
    return command<ReviewCard>(workspaceId, "refresh_card", {
      card_id: id.parse(cardId),
      content_revision: z.iso.datetime({ offset: true }).parse(contentRevision),
    });
  },
  async suspendCard(workspaceId: string, cardId: string, suspended: boolean) {
    return command<ReviewCard>(workspaceId, "suspend_card", {
      card_id: id.parse(cardId),
      suspended: z.boolean().parse(suspended),
    });
  },
  async cards(workspaceId: string, offset: number) {
    const { client, userId, languageId } = await libraryScope(workspaceId);
    return result(
      await client
        .from("review_cards")
        .select("id,knowledge_item_id,direction,state,suspended,due_at")
        .eq("user_id", userId)
        .eq("language_id", languageId)
        .order("id")
        .range(offset, offset + 99),
    );
  },
  async queue(workspaceId: string, limit = 100) {
    const { client, languageId } = await libraryScope(workspaceId);
    return result(
      await client.rpc("practice_queue", {
        p_language_id: languageId,
        p_limit: z.number().int().min(1).max(500).parse(limit),
      }),
    ) as unknown as PracticeQueue;
  },
  async start(workspaceId: string, sessionId: string, mode: PracticeMode) {
    return command<PracticeSession>(workspaceId, "start", {
      session_id: id.parse(sessionId),
      mode: z.enum(["fsrs", "manual"]).parse(mode),
    });
  },
  async finish(workspaceId: string, sessionId: string) {
    return command<PracticeSession>(workspaceId, "finish", {
      session_id: id.parse(sessionId),
    });
  },
  async manualAnswer(
    workspaceId: string,
    input: {
      session_id: string;
      knowledge_item_id: string;
      request_id: string;
      is_correct: boolean;
      response_ms: number;
    },
  ) {
    const payload = z
      .object({
        session_id: id,
        knowledge_item_id: id,
        request_id: id,
        is_correct: z.boolean(),
        response_ms: z.number().int().min(0).max(3_600_000),
      })
      .strict()
      .parse(input);
    return command<PracticeAnswer>(workspaceId, "manual_answer", payload);
  },
  async review(workspaceId: string, input: ReviewRequest): Promise<ReviewLog> {
    const request = reviewRequestSchema.parse(input);
    const { client, languageId } = await libraryScope(workspaceId);
    if (request.language_id !== languageId)
      throw new Error("Không thể ghi dữ liệu sang workspace khác.");
    const response = await client.functions.invoke<ReviewLog>(
      "practice-review",
      { body: request },
    );
    if (response.error) {
      // Keep server's Vietnamese message; never log tokens or request headers.
      const context = response.error.context;
      if (context instanceof Response) {
        const body = await context.json().catch(() => null);
        if (body?.error) throw new Error(body.error);
      }
      throw response.error;
    }
    return result(response);
  },
};
