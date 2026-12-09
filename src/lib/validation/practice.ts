import { z } from "zod";
export const ratingSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
]);
export const retentionSchema = z.number().min(0.7).max(0.99);
export const reviewRequestSchema = z
  .object({
    language_id: z.uuid(),
    card_id: z.uuid(),
    session_id: z.uuid(),
    request_id: z.uuid(),
    expected_revision: z.number().int().nonnegative(),
    rating: ratingSchema,
    response_ms: z.number().int().min(0).max(3_600_000),
  })
  .strict();
export type ReviewRequest = z.infer<typeof reviewRequestSchema>;
