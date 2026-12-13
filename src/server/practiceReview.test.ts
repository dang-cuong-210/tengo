import { beforeEach, it, expect, vi } from "vitest";
import {
  createReviewHandler,
  reviewRepository,
  type ReviewRepository,
} from "./practiceReview";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/database.types";
import { newCard } from "../test-fixtures/practice";
import type { ReviewLog } from "../types/practice";
const input = {
  language_id: newCard.language_id,
  card_id: newCard.id,
  session_id: newCard.knowledge_item_id,
  request_id: newCard.user_id,
  expected_revision: 0,
  rating: 3,
  response_ms: 1240,
};
let repository: ReviewRepository;
const authenticate = vi.fn();
const request = (body: unknown = input, token = "existing-qa-fixture") =>
  new Request("http://localhost/practice-review", {
    method: "POST",
    headers: token ? { Authorization: "Bearer " + token } : {},
    body: JSON.stringify(body),
  });
beforeEach(() => {
  repository = {
    existing: vi.fn().mockResolvedValue(null),
    card: vi.fn().mockResolvedValue(newCard),
    retention: vi.fn().mockResolvedValue(0.9),
    commit: vi.fn().mockResolvedValue({ id: "persisted" }),
  };
  authenticate
    .mockReset()
    .mockResolvedValue({ userId: newCard.user_id, repository });
});
const handler = () =>
  createReviewHandler({
    authenticate,
    now: () => new Date("2026-12-01T00:00:00Z"),
  });
it("PostgREST missing or RLS-hidden rows produce access-denied rather than retryable server failure", async () => {
  const client = createClient<Database>(
    "https://practice.example.test",
    "sb_publishable_local_fixture_only",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async () =>
          Response.json(
            { code: "PGRST116", message: "zero rows" },
            { status: 406 },
          ),
      },
    },
  );
  const repo = reviewRepository(client, client, newCard.user_id);
  await expect(repo.card(newCard.language_id, newCard.id)).rejects.toEqual({
    code: "42501",
  });
  await expect(repo.retention(newCard.language_id)).rejects.toEqual({
    code: "42501",
  });
});
it("verifies JWT before any repository access", async () => {
  expect((await handler()(request(input, ""))).status).toBe(401);
  expect(authenticate).not.toHaveBeenCalled();
  authenticate.mockRejectedValue({ code: "unauthorized" });
  expect((await handler()(request())).status).toBe(401);
  expect(repository.card).not.toHaveBeenCalled();
});
it("accepts CORS preflight without credentials but rejects non-POST writes", async () => {
  expect(
    (await handler()(new Request("http://localhost", { method: "OPTIONS" })))
      .status,
  ).toBe(204);
  expect((await handler()(new Request("http://localhost"))).status).toBe(405);
  expect(authenticate).not.toHaveBeenCalled();
});
it("server computes schedule from verified owner and workspace retention", async () => {
  const response = await handler()(request());
  expect(response.status).toBe(200);
  expect(repository.card).toHaveBeenCalledWith(
    input.language_id,
    input.card_id,
  );
  expect(repository.commit).toHaveBeenCalledWith(
    newCard.user_id,
    expect.objectContaining({
      request: input,
      desired_retention: 0.9,
      algorithm_version: newCard.algorithm_version,
      next: expect.objectContaining({
        repetitions: 1,
        due_at: "2026-12-05T18:39:55.164Z",
      }),
    }),
  );
});
it.each([
  { user_id: "other" },
  { next: { state: 2 } },
  { rating: 5 },
  { response_ms: -1 },
])("rejects client-supplied or invalid input %j", async (patch) => {
  expect((await handler()(request({ ...input, ...patch }))).status).toBe(400);
  expect(repository.commit).not.toHaveBeenCalled();
});
it("replay succeeds after session finish or knowledge soft delete without recomputation", async () => {
  vi.mocked(repository.existing).mockResolvedValue({
    ...input,
    user_id: newCard.user_id,
    id: "original",
  } as ReviewLog);
  const response = await handler()(request());
  expect(response.status).toBe(200);
  expect((await response.json()).id).toBe("original");
  expect(repository.card).not.toHaveBeenCalled();
  expect(repository.commit).not.toHaveBeenCalled();
});
it("rejects altered payload under an existing request ID", async () => {
  vi.mocked(repository.existing).mockResolvedValue({
    ...input,
    rating: 4,
  } as ReviewLog);
  expect((await handler()(request())).status).toBe(409);
  expect(repository.commit).not.toHaveBeenCalled();
});
it("stale revision fails before scheduling; atomic commit races return conflict", async () => {
  vi.mocked(repository.card).mockResolvedValue({ ...newCard, revision: 1 });
  expect((await handler()(request())).status).toBe(409);
  vi.mocked(repository.card).mockResolvedValue(newCard);
  vi.mocked(repository.commit).mockRejectedValue({ code: "40001" });
  expect((await handler()(request())).status).toBe(409);
});
it("RLS denial returns a Vietnamese error without exposing internal details", async () => {
  vi.mocked(repository.card).mockRejectedValue({
    code: "42501",
    message: "secret internal details",
  });
  const response = await handler()(request());
  expect(response.status).toBe(403);
  expect(await response.text()).not.toContain("secret internal details");
});
it("network failure returns retry message and preserves request ID contract", async () => {
  vi.mocked(repository.commit).mockRejectedValue(new Error("fetch failed"));
  const response = await handler()(request());
  expect(response.status).toBe(500);
  expect((await response.json()).error).toContain("cùng mã yêu cầu");
});
it("malformed and oversized JSON never reaches commit", async () => {
  const malformed = new Request("http://localhost", {
    method: "POST",
    headers: { Authorization: "Bearer fixture" },
    body: "{",
  });
  expect((await handler()(malformed)).status).toBe(400);
  expect((await handler()(request("a".repeat(9000)))).status).toBe(413);
  expect(repository.commit).not.toHaveBeenCalled();
});
