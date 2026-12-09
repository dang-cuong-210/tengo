import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "../lib/supabase/database.types.ts";
import { scheduleReview } from "../lib/fsrs/engine.ts";
import {
  reviewRequestSchema,
  type ReviewRequest,
} from "../lib/validation/practice.ts";
import type { ReviewCard, ReviewLog } from "../types/practice.ts";

export interface ReviewRepository {
  existing(requestId: string): Promise<ReviewLog | null>;
  card(languageId: string, cardId: string): Promise<ReviewCard>;
  retention(languageId: string): Promise<number>;
  commit(userId: string, payload: Json): Promise<ReviewLog>;
}
export interface ReviewDependencies {
  authenticate(
    token: string,
  ): Promise<{ userId: string; repository: ReviewRepository }>;
  now?: () => Date;
}
export function sameReview(log: ReviewLog, request: ReviewRequest) {
  return (
    log.request_id === request.request_id &&
    log.language_id === request.language_id &&
    log.card_id === request.card_id &&
    log.session_id === request.session_id &&
    log.expected_revision === request.expected_revision &&
    log.rating === request.rating &&
    log.response_ms === request.response_ms
  );
}
const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
export function createReviewHandler(deps: ReviewDependencies) {
  return async (request: Request): Promise<Response> => {
    if (request.method === "OPTIONS")
      return new Response(null, { status: 204, headers });
    if (request.method !== "POST")
      return new Response(JSON.stringify({ error: "Chỉ hỗ trợ POST." }), {
        status: 405,
        headers,
      });
    try {
      const token = request.headers
        .get("authorization")
        ?.match(/^Bearer (.+)$/i)?.[1];
      if (!token)
        return new Response(
          JSON.stringify({ error: "Vui lòng đăng nhập lại." }),
          { status: 401, headers },
        );
      const { userId, repository } = await deps.authenticate(token);
      const text = await request.text();
      if (text.length > 8192)
        return new Response(JSON.stringify({ error: "Yêu cầu quá lớn." }), {
          status: 413,
          headers,
        });
      const input = reviewRequestSchema.parse(JSON.parse(text));
      const previous = await repository.existing(input.request_id);
      if (previous) {
        if (!sameReview(previous, input)) throw { code: "23505" };
        return new Response(JSON.stringify(previous), { headers });
      }
      const card = await repository.card(input.language_id, input.card_id);
      if (card.revision !== input.expected_revision) throw { code: "40001" };
      const retention = await repository.retention(input.language_id),
        now = (deps.now ?? (() => new Date()))();
      const scheduled = await scheduleReview(
        card,
        input.rating,
        retention,
        now,
      );
      const result = await repository.commit(
        userId,
        JSON.parse(
          JSON.stringify({
            request: input,
            next: scheduled.next,
            content_revision: card.content_revision,
            reviewed_at: now.toISOString(),
            desired_retention: retention,
            algorithm_version: scheduled.algorithm_version,
            scheduler_config: scheduled.config,
          }),
        ) as Json,
      );
      return new Response(JSON.stringify(result), { headers });
    } catch (error) {
      const code =
        error && typeof error === "object" && "code" in error
          ? error.code
          : null;
      const status =
        code === "unauthorized"
          ? 401
          : code === "40001" || code === "23505"
            ? 409
            : code === "42501"
              ? 403
              : code === "23514" ||
                  error instanceof SyntaxError ||
                  (error instanceof Error && error.name === "ZodError")
                ? 400
                : 500;
      const message =
        status === 401
          ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
          : status === 409
            ? "Thẻ đã thay đổi hoặc mã yêu cầu đã được sử dụng. Tải lại trước khi tiếp tục."
            : status === 403
              ? "Bạn không có quyền truy cập dữ liệu này."
              : status === 400
                ? "Không thể ghi nhận: kiểm tra thẻ đến hạn, giới hạn ngày học và dữ liệu nhập."
                : "Chưa thể lưu lượt ôn tập. Hãy thử lại với cùng mã yêu cầu.";
      return new Response(JSON.stringify({ error: message, code }), {
        status,
        headers,
      });
    }
  };
}

// User client carries the VERIFIED user's JWT (RLS applies to every read).
// Admin client is constructed only in the Edge Function, never in browser code.
export function reviewRepository(
  user: SupabaseClient<Database>,
  admin: SupabaseClient<Database>,
  userId: string,
): ReviewRepository {
  const checked = <T>({
    data,
    error,
  }: {
    data: T;
    error: unknown;
  }): NonNullable<T> => {
    if (
      error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "PGRST116"
    )
      throw { code: "42501" };
    if (error) throw error;
    if (data == null) throw { code: "42501" };
    return data;
  };
  return {
    async existing(id) {
      const response = await user
        .from("review_logs")
        .select()
        .eq("user_id", userId)
        .eq("request_id", id)
        .maybeSingle();
      if (response.error) throw response.error;
      return response.data;
    },
    async card(languageId, id) {
      return checked(
        await user
          .from("review_cards")
          .select()
          .eq("user_id", userId)
          .eq("language_id", languageId)
          .eq("id", id)
          .single(),
      );
    },
    async retention(id) {
      return checked(
        await user
          .from("language_settings")
          .select("desired_retention")
          .eq("user_id", userId)
          .eq("language_id", id)
          .single(),
      ).desired_retention;
    },
    async commit(id, payload) {
      return checked(
        await admin.rpc("commit_fsrs_review", {
          p_user_id: id,
          p_payload: payload,
        }),
      ) as unknown as ReviewLog;
    },
  };
}
