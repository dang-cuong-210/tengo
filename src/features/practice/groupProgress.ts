import { z } from "zod";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { groupIdSchema, librarySelectionSchema } from "./librarySelection";
import { findSavedGroup, replaceSavedGroupSelection, groupProgressStorageKey, type SavedGroup } from "./savedGroups";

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
const baseKey = (scope: Scope) => groupProgressStorageKey(scope);
const revisionKey = groupProgressStorageKey;
const keyFor = (scope: Scope) => revisionKey(scope, findSavedGroup(scope.userId, scope.workspaceId, scope.groupId)?.progressRevision);
export function readGroupProgress(scope: Scope): Progress {
  const key = keyFor(scope);
  const unsaved = fallback.get(key) ?? [];
  try {
    scopeSchema.parse(scope);
    const raw = localStorage.getItem(key);
    if (!raw) return { completed: unsaved, saved: !unsaved.length };
    const stored = schema.parse(JSON.parse(raw));
    if (baseKey(stored) !== baseKey(scope)) throw Error("scope");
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
  const membership = findSavedGroup(scope.userId, scope.workspaceId, scope.groupId)?.selection.ids;
  const allowed = membership ? new Set(membership) : undefined;
  const completed = [...new Set([...previous.completed, ...acknowledged])].filter(id => !allowed || allowed.has(id));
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

/** A revisioned checkpoint makes selection + progress changes atomic to readers.
 * Stage retained progress first, then switch the registry pointer in one write.
 * If either write fails, the original group and checkpoint stay readable. */
export function editGroupMembers(expected: SavedGroup, ids: string[]): boolean {
  const scope = expected.selection;
  if (!librarySelectionSchema.safeParse({ ...scope, ids }).success) return false;
  const current = findSavedGroup(scope.userId, scope.workspaceId, scope.groupId);
  if (!current || current.progressRevision !== expected.progressRevision ||
      current.selection.ids.length !== expected.selection.ids.length ||
      current.selection.ids.some((id, i) => id !== expected.selection.ids[i])) return false;
  const previous = readGroupProgress(scope);
  if (!previous.saved) return false;
  const retained = new Set(ids.filter(id => current.selection.ids.includes(id)));
  const revision = crypto.randomUUID();
  const stagedKey = revisionKey(scope, revision);
  try {
    const data = schema.parse({ userId: scope.userId, workspaceId: scope.workspaceId, groupId: scope.groupId,
      completed: previous.completed.filter(id => retained.has(id)) });
    localStorage.setItem(stagedKey, JSON.stringify(data));
  } catch {
    return false;
  }
  if (!replaceSavedGroupSelection(expected, ids, revision)) {
    try { localStorage.removeItem(stagedKey); } catch { /* unused revision */ }
    return false;
  }
  // The original snapshot is no longer needed. Cleanup failure is harmless.
  const oldKey = revisionKey(scope, expected.progressRevision);
  try { localStorage.removeItem(oldKey); } catch { /* unused revision */ }
  fallback.delete(oldKey);
  return true;
}
