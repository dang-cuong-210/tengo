import type { Language } from "../../types/domain";
import { knowledgeService } from "../../services/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { librarySelectionSchema } from "./librarySelection";
import { findSavedGroup, type SavedGroup } from "./savedGroups";
import { editGroupMembers } from "./groupProgress";
import { read } from "./resume";

export async function validateGroupAdditions(language: Language, ids: string[]) {
  for (let index = 0; index < ids.length; index += 50) {
    const batch = ids.slice(index, index + 50);
    const rows = await knowledgeService.getMany(language.id, batch);
    const valid = new Set(rows.filter(item => item.user_id === language.user_id &&
      item.language_id === language.id && item.deleted_at === null && item.memorized_at === null).map(item => item.id));
    if (batch.some(id => !valid.has(id))) throw new Error("changed");
  }
}

export function planGroupAddition(group: SavedGroup, selected: string[]) {
  const unique = [...new Set(selected)];
  const existing = new Set(group.selection.ids);
  const added = unique.filter(id => !existing.has(id));
  return { added, already: unique.length - added.length, ids: [...group.selection.ids, ...added] };
}

/** Revalidate the new IDs, preserve the current checkpoint and reject concurrent edits. */
export async function appendGroupMembers(language: Language, group: SavedGroup, selected: string[]) {
  if (group.selection.workspaceId !== language.id || group.selection.userId !== language.user_id) throw new Error("changed");
  if (read(language)) throw new Error("session");
  const plan = planGroupAddition(group, selected);
  if (plan.ids.length > bulkLimit) throw new Error("limit");
  if (!librarySelectionSchema.safeParse({ ...group.selection, ids: plan.ids }).success) throw new Error("changed");
  const latest = findSavedGroup(language.user_id, language.id, group.selection.groupId);
  if (!latest || latest.progressRevision !== group.progressRevision ||
      latest.selection.ids.length !== group.selection.ids.length ||
      latest.selection.ids.some((id, index) => id !== group.selection.ids[index])) throw new Error("changed");
  if (!plan.added.length) return { group: latest, count: 0, already: plan.already };
  await validateGroupAdditions(language, plan.added);
  if (read(language)) throw new Error("session");
  if (!editGroupMembers(group, plan.ids)) throw new Error("changed");
  const updated = findSavedGroup(language.user_id, language.id, group.selection.groupId);
  if (!updated) throw new Error("storage");
  return { group: updated, count: plan.added.length, already: plan.already };
}
