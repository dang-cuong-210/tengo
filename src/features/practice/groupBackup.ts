import { z } from "zod";
import type { Language } from "../../types/domain";
import { libraryIdSchema } from "../../lib/validation/knowledge";
import { knowledgeService } from "../../services/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { groupIdSchema } from "./librarySelection";
import {
  appendSavedGroupBatch, groupCategoryLimit, groupNameLimit, groupProgressStorageKey,
  readSavedGroups, savedGroupLimit, type SavedGroup,
} from "./savedGroups";
import { readGroupProgress } from "./groupProgress";
import { read } from "./resume";

export const groupBackupMaxBytes = 3 * 1024 * 1024;
const timestamp = z.number().int().nonnegative().max(8640000000000000);
const uniqueIds = z.array(libraryIdSchema).max(bulkLimit).refine(ids => new Set(ids).size === ids.length);
const backupGroupSchema = z.object({
  groupId: groupIdSchema, ids: uniqueIds.refine(ids => ids.length > 0),
  name: z.string().trim().max(groupNameLimit).optional(),
  category: z.string().trim().max(groupCategoryLimit).optional(),
  createdAt: timestamp, pinnedAt: timestamp.optional(), completed: uniqueIds,
}).refine(group => group.completed.every(id => group.ids.includes(id)));
const backupSchema = z.object({
  format: z.literal("tengo-practice-groups"),
  version: z.literal(1),
  userId: libraryIdSchema, workspaceId: libraryIdSchema,
  exportedAt: timestamp,
  groups: z.array(backupGroupSchema).max(savedGroupLimit)
    .refine(groups => new Set(groups.map(group => group.groupId)).size === groups.length),
});
type Backup = z.infer<typeof backupSchema>;
type BackupGroup = Backup["groups"][number];

export function makeGroupBackup(language: Pick<Language, "id" | "user_id">): Backup {
  const data = readSavedGroups(language.user_id, language.id);
  if (!data.saved) throw new Error("storage");
  return backupSchema.parse({
    format: "tengo-practice-groups", version: 1, userId: language.user_id, workspaceId: language.id,
    exportedAt: Date.now(),
    groups: data.groups.map(group => {
      const progress = readGroupProgress(group.selection);
      if (!progress.saved) throw new Error("progress");
      return {
        groupId: group.selection.groupId, ids: group.selection.ids, createdAt: group.createdAt,
        name: group.name, category: group.category, pinnedAt: group.pinnedAt,
        completed: group.selection.ids.filter(id => progress.completed.includes(id)),
      };
    }),
  });
}

export function parseGroupBackup(text: string, language: Pick<Language, "id" | "user_id">): Backup {
  if (new TextEncoder().encode(text).byteLength > groupBackupMaxBytes) throw new Error("size");
  let result: ReturnType<typeof backupSchema.safeParse>;
  try { result = backupSchema.safeParse(JSON.parse(text)); } catch { throw new Error("format"); }
  if (!result.success) throw new Error("format");
  if (result.data.userId !== language.user_id || result.data.workspaceId !== language.id) throw new Error("scope");
  return result.data;
}

export type GroupRestorePlan = {
  userId: string; workspaceId: string; groups: BackupGroup[];
  existing: number; unavailable: number; empty: number;
};

export function planGroupRestore(backup: Backup, existing: SavedGroup[], available: Set<string>): GroupRestorePlan {
  const known = new Set(existing.map(group => group.selection.groupId));
  let skipped = 0, unavailable = 0, empty = 0;
  const groups: BackupGroup[] = [];
  for (const group of backup.groups) {
    if (known.has(group.groupId)) { skipped++; continue; }
    const ids = group.ids.filter(id => available.has(id));
    unavailable += group.ids.length - ids.length;
    if (!ids.length) { empty++; continue; }
    const retained = new Set(ids);
    groups.push({ ...group, ids, completed: group.completed.filter(id => retained.has(id)) });
  }
  if (groups.length + existing.length > savedGroupLimit) throw new Error("capacity");
  return { userId: backup.userId, workspaceId: backup.workspaceId, groups, existing: skipped, unavailable, empty };
}

export async function prepareGroupRestore(language: Language, text: string): Promise<GroupRestorePlan> {
  const backup = parseGroupBackup(text, language);
  const data = readSavedGroups(language.user_id, language.id);
  if (!data.saved) throw new Error("storage");
  const known = new Set(data.groups.map(group => group.selection.groupId));
  const ids = [...new Set(backup.groups.filter(group => !known.has(group.groupId)).flatMap(group => group.ids))];
  // Validate membership against the current account, including memorized items.
  const available = new Set<string>();
  for (let index = 0; index < ids.length; index += 200) {
    const batch = ids.slice(index, index + 200);
    const rows = await Promise.all([0, 50, 100, 150].filter(offset => offset < batch.length)
      .map(offset => knowledgeService.getMany(language.id, batch.slice(offset, offset + 50))));
    for (const row of rows.flat()) if (row.user_id === language.user_id &&
      row.language_id === language.id && row.deleted_at === null) available.add(row.id);
  }
  const fresh = readSavedGroups(language.user_id, language.id);
  if (!fresh.saved) throw new Error("storage");
  return planGroupRestore(backup, fresh.groups, available);
}

/** Stage all checkpoints, then commit the registry in a single write. */
export function restoreGroupBackup(language: Language, plan: GroupRestorePlan) {
  if (plan.userId !== language.user_id || plan.workspaceId !== language.id) throw new Error("scope");
  if (read(language)) throw new Error("session");
  const data = readSavedGroups(language.user_id, language.id);
  if (!data.saved) throw new Error("storage");
  if (data.groups.length + plan.groups.length > savedGroupLimit) throw new Error("capacity");
  const existing = new Set(data.groups.map(group => group.selection.groupId));
  if (plan.groups.some(group => existing.has(group.groupId))) throw new Error("changed");
  const staged: string[] = [];
  const additions: SavedGroup[] = [];
  try {
    for (const raw of plan.groups) {
      const group = backupGroupSchema.parse(raw);
      const selection = { userId: language.user_id, workspaceId: language.id, groupId: group.groupId, ids: group.ids };
      const progressRevision = crypto.randomUUID();
      const key = groupProgressStorageKey(selection, progressRevision);
      localStorage.setItem(key, JSON.stringify({ userId: selection.userId, workspaceId: selection.workspaceId,
        groupId: selection.groupId, completed: group.completed }));
      staged.push(key);
      additions.push({ selection, progressRevision, name: group.name, category: group.category,
        createdAt: group.createdAt, pinnedAt: group.pinnedAt });
    }
    const result = appendSavedGroupBatch(language.user_id, language.id, additions);
    if (!result.saved) throw new Error("storage");
    return result;
  } catch {
    for (const key of staged) try { localStorage.removeItem(key); } catch { /* unreferenced checkpoint */ }
    throw new Error("storage");
  }
}
