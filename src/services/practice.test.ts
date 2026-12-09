import { beforeEach, it, expect, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "../lib/supabase/database.types";
import { practiceService } from "./practice";
import { newCard } from "../test-fixtures/practice";
const { getClient } = vi.hoisted(() => ({ getClient: vi.fn() }));
vi.mock("../lib/supabase/client", () => ({ db: getClient }));
let requests: { url: URL; body: Record<string, unknown>; headers: Headers }[];
let failure: boolean;
beforeEach(() => {
  requests = [];
  failure = false;
  const client = createClient<Database>(
    "https://practice.example.test",
    "sb_publishable_local_fixture_only",
    {
      auth: { persistSession: false, autoRefreshToken: false },
      global: {
        fetch: async (url, init) => {
          requests.push({
            url: new URL(String(url)),
            body: JSON.parse(String(init?.body ?? "{}")),
            headers: new Headers(init?.headers),
          });
          return failure
            ? Response.json(
                { error: "Thẻ đã thay đổi. Tải lại trước khi tiếp tục." },
                { status: 409 },
              )
            : Response.json(newCard);
        },
      },
    },
  );
  vi.spyOn(client.auth, "getUser").mockResolvedValue({
    data: { user: { id: newCard.user_id } },
    error: null,
  } as Awaited<ReturnType<typeof client.auth.getUser>>);
  getClient.mockReturnValue(client);
});
it("card creation and refresh use workspace RPC without mutable scheduling fields", async () => {
  await practiceService.ensureCard(
    newCard.language_id,
    newCard.knowledge_item_id,
    "reverse",
  );
  expect(requests[0].url.pathname).toBe("/rest/v1/rpc/practice_command");
  expect(requests[0].body).toEqual({
    p_language_id: newCard.language_id,
    p_command: "ensure_card",
    p_payload: {
      knowledge_item_id: newCard.knowledge_item_id,
      direction: "reverse",
    },
  });
  await practiceService.refreshCard(
    newCard.language_id,
    newCard.id,
    newCard.content_revision,
  );
  expect(requests[1].body.p_command).toBe("refresh_card");
});
it("queue validates pagination before sending SQL RPC", async () => {
  await practiceService.queue(newCard.language_id, 25);
  expect(requests[0].body).toEqual({
    p_language_id: newCard.language_id,
    p_limit: 25,
  });
  await expect(
    practiceService.queue(newCard.language_id, 501),
  ).rejects.toThrow();
  expect(requests).toHaveLength(1);
});
it("session start/finish preserve supplied stable session ID", async () => {
  await practiceService.start(newCard.language_id, newCard.id, "manual");
  await practiceService.finish(newCard.language_id, newCard.id);
  expect(requests.map((r) => r.body.p_command)).toEqual(["start", "finish"]);
  expect(requests[0].body.p_payload).toEqual({
    session_id: newCard.id,
    mode: "manual",
  });
});
it("manual answers never send an FSRS state or call the scheduler endpoint", async () => {
  await practiceService.manualAnswer(newCard.language_id, {
    session_id: newCard.id,
    knowledge_item_id: newCard.knowledge_item_id,
    request_id: newCard.user_id,
    is_correct: false,
    response_ms: 124,
  });
  expect(requests[0].body.p_command).toBe("manual_answer");
  expect(requests[0].body.p_payload).not.toHaveProperty("next");
});
const review = () => ({
  language_id: newCard.language_id,
  card_id: newCard.id,
  session_id: newCard.knowledge_item_id,
  request_id: newCard.user_id,
  expected_revision: 0,
  rating: 3 as const,
  response_ms: 12,
});
it("FSRS uses authenticated function endpoint and keeps idempotency ID on retry", async () => {
  await practiceService.review(newCard.language_id, review());
  await practiceService.review(newCard.language_id, review());
  expect(requests[0].url.pathname).toBe("/functions/v1/practice-review");
  expect(requests[0].body.request_id).toBe(requests[1].body.request_id);
  expect(requests[0].body).not.toHaveProperty("user_id");
  expect(requests[0].body).not.toHaveProperty("next");
});
it("cross-workspace review is refused before any network mutation", async () => {
  await expect(
    practiceService.review(newCard.knowledge_item_id, review()),
  ).rejects.toThrow("workspace khác");
  expect(requests).toHaveLength(0);
});
it("Vietnamese server errors survive SDK FunctionsHttpError", async () => {
  failure = true;
  await expect(
    practiceService.review(newCard.language_id, review()),
  ).rejects.toThrow("Thẻ đã thay đổi");
});
it("invalid/manual forged payload never sends a mutation", async () => {
  await expect(
    practiceService.manualAnswer(newCard.language_id, {
      session_id: newCard.id,
      knowledge_item_id: newCard.knowledge_item_id,
      request_id: newCard.user_id,
      is_correct: true,
      response_ms: -1,
    }),
  ).rejects.toThrow();
  expect(requests).toHaveLength(0);
});
