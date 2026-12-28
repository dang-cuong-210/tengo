import { z } from "zod";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";

export const groupIdSchema = z.union([z.uuid(), z.string().regex(/^legacy-[a-zA-Z0-9_-]{1,40}$/)]);

const schema = z.object({
  librarySelection: z.object({
    userId: libraryIdSchema,
    workspaceId: libraryIdSchema,
    groupId: groupIdSchema.optional(),
    ids: z.array(libraryIdSchema).min(1).max(bulkLimit)
      .refine(ids => new Set(ids).size === ids.length),
  }),
});
export type LibraryPracticeSelection = z.infer<typeof schema>["librarySelection"];

// History state carries identifiers only, not vocabulary content. Never interpret
// absent, malformed, or another account/workspace's selection as an unfiltered quiz.
export function readLibrarySelection(state: unknown, userId: string, workspaceId: string): LibraryPracticeSelection | null {
  const parsed = schema.safeParse(state);
  if (!parsed.success) return null;
  const selection = parsed.data.librarySelection;
  return selection.userId === userId && selection.workspaceId === workspaceId ? selection : null;
}
