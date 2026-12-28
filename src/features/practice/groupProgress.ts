import { z } from "zod";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { groupIdSchema } from "./librarySelection";

const scopeSchema = z.object({
  userId: libraryIdSchema,
  workspaceId: libraryIdSchema,
  groupId: groupIdSchema,
});
type Scope = z.infer<typeof scopeSchema>;
type Progress = { completed: string[]; saved: boolean };
const schema = scopeSchema.extend({
  completed: z.array(libraryIdSchema).max(bulkLimit).refine(ids => new Set(ids).size === ids.length),
});
// Only confirmed item IDs are retained. No answers or vocabulary text are stored.
const fallback = new Map<string, string[]>();
const keyFor = (scope: Scope) => "tengo.library-group.v1:" + scope.userId + ":" + scope.workspaceId + ":" + scope.groupId;
export function readGroupProgress(scope: Scope): Progress {
  const key = keyFor(scope);
  const unsaved = fallback.get(key) ?? [];
  try {
    scopeSchema.parse(scope);
    const raw = localStorage.getItem(key);
    if (!raw) return { completed: unsaved, saved: !unsaved.length };
    const stored = schema.parse(JSON.parse(raw));
    if (keyFor(stored) !== key) throw Error("scope");
    const completed = [...new Set([...stored.completed, ...unsaved])];
    if (completed.length > bulkLimit) throw Error("limit");
    return { completed, saved: !unsaved.length };
  } catch {
    return { completed: unsaved, saved: false };
  }
}
export function recordGroupProgress(scope: Scope, acknowledged: string[]): Progress {
  const key = keyFor(scope);
  const previous = readGroupProgress(scope);
  const completed = [...new Set([...previous.completed, ...acknowledged])];
  try {
    const data = schema.parse({ ...scope, completed });
    try {
      localStorage.setItem(key, JSON.stringify(data));
      fallback.delete(key);
      return { completed, saved: true };
    } catch {
      fallback.set(key, completed);
      return { completed, saved: false };
    }
  } catch {
    return { completed: previous.completed, saved: false };
  }
}
export function resetGroupProgress(scope: Scope): Progress {
  const key = keyFor(scope);
  try {
    scopeSchema.parse(scope);
    localStorage.removeItem(key);
    fallback.delete(key);
    return { completed: [], saved: true };
  } catch {
    return { ...readGroupProgress(scope), saved: false };
  }
}
