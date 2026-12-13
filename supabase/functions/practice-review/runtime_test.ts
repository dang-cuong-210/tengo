import { scheduleReview } from "../../../src/lib/fsrs/engine.ts";
import { newCard } from "../../../src/test-fixtures/practice.ts";
import { createReviewHandler } from "../../../src/server/practiceReview.ts";
Deno.test(
  "FSRS-7 pinned scheduler executes in Deno without native bindings",
  async () => {
    const result = await scheduleReview(
      newCard,
      3,
      0.9,
      new Date("2026-12-01T00:00:00Z"),
    );
    if (
      result.next.due_at !== "2026-12-05T18:39:55.164Z" ||
      result.next.stability_fast <= 0
    )
      throw Error("Deno scheduler regression");
  },
);
Deno.test(
  "Edge handler requires verified authentication before repository access",
  async () => {
    let verified = false;
    const handler = createReviewHandler({
      authenticate: async () => {
        verified = true;
        throw { code: "unauthorized" };
      },
    });
    const request = new Request("http://localhost", {
      method: "POST",
      headers: { Authorization: "Bearer local-invalid-fixture" },
      body: "{}",
    });
    if ((await handler(request)).status !== 401 || !verified)
      throw Error("Authentication guard regression");
  },
);
