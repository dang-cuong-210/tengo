import { z } from "zod";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { groupIdSchema, librarySelectionSchema, type LibraryPracticeSelection } from "./librarySelection";

export const savedGroupLimit = 20;
const scopeSchema = z.object({ userId: libraryIdSchema, workspaceId: libraryIdSchema });
const savedSelectionSchema = librarySelectionSchema.extend({ groupId: groupIdSchema });
const savedGroupSchema = z.object({
  selection: savedSelectionSchema,
  createdAt: z.number().int().nonnegative().max(8640000000000000),
});
const groupsSchema = z.array(savedGroupSchema).max(savedGroupLimit)
  .refine(groups => new Set(groups.map(group => group.selection.groupId)).size === groups.length);
export type SavedGroup = z.infer<typeof savedGroupSchema>;
type ReadResult = { groups: SavedGroup[]; saved: boolean };
export type SaveGroupResult = "saved" | "full" | "unavailable";

function keyFor(userId: string, workspaceId: string) {
  return "tengo.saved-groups.v1:" + userId + ":" + workspaceId;
}
export function readSavedGroups(userId: string, workspaceId: string): ReadResult {
  try {
    scopeSchema.parse({ userId, workspaceId });
    const raw = localStorage.getItem(keyFor(userId, workspaceId));
    const groups = raw ? groupsSchema.parse(JSON.parse(raw)) : [];
    if (groups.some(({ selection }) => selection.userId !== userId || selection.workspaceId !== workspaceId)) throw Error("scope");
    return { groups: groups.sort((a, b) => b.createdAt - a.createdAt), saved: true };
  } catch {
    return { groups: [], saved: false };
  }
}
export function findSavedGroup(userId: string, workspaceId: string, groupId: string) {
  return readSavedGroups(userId, workspaceId).groups.find(group => group.selection.groupId === groupId);
}
export function saveGroupSelection(value: LibraryPracticeSelection): SaveGroupResult {
  const parsed = savedSelectionSchema.safeParse(value);
  if (!parsed.success) return "unavailable";
  const selection = parsed.data;
  const { userId, workspaceId, groupId } = selection;
  const previous = readSavedGroups(userId, workspaceId);
  if (!previous.saved) return "unavailable";
  const existing = previous.groups.find(group => group.selection.groupId === groupId);
  if (existing) {
    // Never replace the selected IDs of a group whose progress already exists.
    const ids = new Set(existing.selection.ids);
    return ids.size === selection.ids.length && selection.ids.every(id => ids.has(id)) ? "saved" : "unavailable";
  }
  if (previous.groups.length >= savedGroupLimit) return "full";
  try {
    localStorage.setItem(keyFor(userId, workspaceId), JSON.stringify([
      { selection, createdAt: Date.now() }, ...previous.groups,
    ]));
    return "saved";
  } catch {
    return "unavailable";
  }
}
export function removeSavedGroup(userId: string, workspaceId: string, groupId: string): ReadResult {
  const previous = readSavedGroups(userId, workspaceId);
  if (!previous.saved || !groupIdSchema.safeParse(groupId).success) return { ...previous, saved: false };
  const groups = previous.groups.filter(group => group.selection.groupId !== groupId);
  try {
    localStorage.setItem(keyFor(userId, workspaceId), JSON.stringify(groups));
    return { groups, saved: true };
  } catch {
    return { ...previous, saved: false };
  }
}
