import {
  duplicateInputSchema,
  type DuplicateInput,
} from "../lib/validation/knowledge";
import { libraryScope, result, knowledgeRecord } from "./libraryScope";
// Advisory only: the database's partial unique index is the race-safe authority.
export const duplicateService = {
  async find(workspaceId: string, input: DuplicateInput) {
    const { kind, title, excludeId } = duplicateInputSchema.parse(input);
    const { client, languageId } = await libraryScope(workspaceId);
    return result(
      await client.rpc("find_knowledge_duplicates", {
        p_language_id: languageId,
        p_kind: kind,
        p_title: title,
        p_exclude_id: excludeId ?? null,
      }),
    ).map(knowledgeRecord);
  },
};
