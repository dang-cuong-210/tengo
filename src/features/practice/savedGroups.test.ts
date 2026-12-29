import { test, expect } from "vitest";
import type { Language } from "../../types/domain";
import { makeGroupBackup, parseGroupBackup, planGroupRestore, restoreGroupBackup } from "./groupBackup";
import { readSavedGroups, findSavedGroup, saveGroupSelection, removeSavedGroup, savedGroupLimit, groupNameLimit, groupCategoryLimit, groupSearchKey, savedGroupName, updateSavedGroupMetadata, setSavedGroupPinned } from "./savedGroups";
import { groupPracticePath } from "./librarySelection";
import { readGroupProgress, recordGroupProgress, resetGroupProgress, editGroupMembers } from "./groupProgress";
const userId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const groupId = "44444444-4444-4444-8444-444444444444";
const itemA = "55555555-5555-4555-8555-555555555555";
const itemB = "66666666-6666-4666-8666-666666666666";
const selection = { userId, workspaceId, groupId, ids: [itemA, itemB] };
const key = "tengo.saved-groups.v1:" + userId + ":" + workspaceId;

test("saved groups retain exact IDs, are scoped, and can be removed without touching progress", () => {
  localStorage.removeItem(key);
  expect(readSavedGroups(userId, workspaceId)).toEqual({ groups: [], saved: true });
  expect(saveGroupSelection(selection)).toBe("saved");
  expect(findSavedGroup(userId, workspaceId, groupId)?.selection).toEqual(selection);
  expect(groupPracticePath(selection)).toContain("group=" + groupId);
  expect(groupPracticePath(selection)).not.toContain(itemA);
  expect(saveGroupSelection({ ...selection, ids: [itemB, itemA] })).toBe("saved");
  expect(saveGroupSelection({ ...selection, ids: [itemA] })).toBe("unavailable");
  expect(readSavedGroups(userId, workspaceId).groups).toHaveLength(1);
  expect(findSavedGroup(other, workspaceId, groupId)).toBeUndefined();
  expect(findSavedGroup(userId, other, groupId)).toBeUndefined();
  recordGroupProgress(selection, [itemA]);
  expect(removeSavedGroup(userId, workspaceId, groupId)).toEqual({ groups: [], saved: true });
  expect(findSavedGroup(userId, workspaceId, groupId)).toBeUndefined();
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  resetGroupProgress(selection);
  localStorage.removeItem(key);
});

test("saved group capacity and corrupt records never silently overwrite existing groups", () => {
  localStorage.removeItem(key);
  for (let index = 0; index < savedGroupLimit; index++) {
    expect(saveGroupSelection({ ...selection, groupId: crypto.randomUUID() })).toBe("saved");
  }
  expect(saveGroupSelection(selection)).toBe("full");
  expect(readSavedGroups(userId, workspaceId).groups).toHaveLength(savedGroupLimit);
  localStorage.setItem(key, "not JSON");
  expect(readSavedGroups(userId, workspaceId).saved).toBe(false);
  expect(saveGroupSelection(selection)).toBe("unavailable");
  expect(localStorage.getItem(key)).toBe("not JSON");
  localStorage.removeItem(key);
});

test("group metadata edits are backward compatible and preserve selected IDs and progress", () => {
  localStorage.removeItem(key);
  resetGroupProgress(selection);
  expect(saveGroupSelection(selection)).toBe("saved");
  const original = findSavedGroup(userId, workspaceId, groupId)!;
  expect(savedGroupName(original)).toBe("Nhóm 2 mục");
  recordGroupProgress(selection, [itemA]);
  expect(updateSavedGroupMetadata(userId, workspaceId, groupId, { name: " Tiếng Nhật N1 ", category: " JLPT " }).saved).toBe(true);
  const edited = findSavedGroup(userId, workspaceId, groupId)!;
  expect(edited).toEqual({ ...original, name: "Tiếng Nhật N1", category: "JLPT" });
  expect(savedGroupName(edited)).toBe("Tiếng Nhật N1");
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  expect(updateSavedGroupMetadata(other, workspaceId, groupId, { name: "wrong scope", category: "" }).saved).toBe(false);
  expect(updateSavedGroupMetadata(userId, workspaceId, groupId, { name: "x".repeat(groupNameLimit + 1), category: "" }).saved).toBe(false);
  expect(updateSavedGroupMetadata(userId, workspaceId, groupId, { name: "", category: "x".repeat(groupCategoryLimit + 1) }).saved).toBe(false);
  expect(findSavedGroup(userId, workspaceId, groupId)).toEqual(edited);
  expect(saveGroupSelection(selection)).toBe("saved");
  expect(findSavedGroup(userId, workspaceId, groupId)).toEqual(edited);
  expect(updateSavedGroupMetadata(userId, workspaceId, groupId, { name: " ", category: " " }).saved).toBe(true);
  expect(findSavedGroup(userId, workspaceId, groupId)).toEqual(original);
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  resetGroupProgress(selection);
  localStorage.removeItem(key);
});

test("group search matches accents and fullwidth Latin without confusing voiced kana", () => {
  expect(groupSearchKey("TIẾNG NHẬT – ĐỌC")).toBe("tieng nhat – doc");
  expect(groupSearchKey(" Ｎ１ ")).toBe("n1");
  expect(groupSearchKey("ば")).not.toBe(groupSearchKey("は"));
});

test("membership edits keep identity, metadata and retained progress, and reject stale changes", () => {
  localStorage.removeItem(key);
  resetGroupProgress(selection);
  expect(saveGroupSelection(selection)).toBe("saved");
  updateSavedGroupMetadata(userId, workspaceId, groupId, { name: "Ôn nhóm", category: "N1" });
  recordGroupProgress(selection, [itemA, itemB]);
  const before = findSavedGroup(userId, workspaceId, groupId)!;
  expect(editGroupMembers(before, [])).toBe(false);
  expect(editGroupMembers(before, [itemA, itemA])).toBe(false);
  expect(editGroupMembers(before, [itemA, other])).toBe(true);
  const after = findSavedGroup(userId, workspaceId, groupId)!;
  expect(after.selection).toEqual({ ...selection, ids: [itemA, other] });
  expect(after.name).toBe("Ôn nhóm");
  expect(after.category).toBe("N1");
  expect(after.createdAt).toBe(before.createdAt);
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  expect(editGroupMembers(before, [itemB])).toBe(false);
  expect(recordGroupProgress(selection, [itemB, other]).completed).toEqual([itemA, other]);
  expect(editGroupMembers(after, [itemA, itemB])).toBe(true);
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  expect(removeSavedGroup(userId, workspaceId, groupId).saved).toBe(true);
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  resetGroupProgress(selection);
  localStorage.removeItem(key);
});

test("adding existing selections deduplicates and retains the original group ordering", async () => {
  const { planGroupAddition } = await import("./groupMembership");
  const group = { selection, createdAt: Date.now() };
  expect(planGroupAddition(group, [itemB, other, itemB, other])).toEqual({
    added: [other], already: 1, ids: [itemA, itemB, other],
  });
  expect(planGroupAddition(group, [itemA, itemB])).toEqual({
    added: [], already: 2, ids: [itemA, itemB],
  });
});

test("pinning is persistent, scoped and preserves membership, progress and metadata", () => {
  localStorage.removeItem(key);
  resetGroupProgress(selection);
  const secondGroupId = crypto.randomUUID();
  expect(saveGroupSelection(selection)).toBe("saved");
  expect(saveGroupSelection({ ...selection, groupId: secondGroupId })).toBe("saved");
  updateSavedGroupMetadata(userId, workspaceId, groupId, { name: "Quan trọng", category: "N1" });
  recordGroupProgress(selection, [itemA]);
  const original = findSavedGroup(userId, workspaceId, groupId)!;
  expect(setSavedGroupPinned(other, workspaceId, groupId, true).saved).toBe(false);
  expect(setSavedGroupPinned(userId, workspaceId, crypto.randomUUID(), true).saved).toBe(false);
  expect(setSavedGroupPinned(userId, workspaceId, groupId, true).saved).toBe(true);
  const pinned = findSavedGroup(userId, workspaceId, groupId)!;
  expect(pinned.pinnedAt).toBeDefined();
  expect(pinned).toEqual({ ...original, pinnedAt: pinned.pinnedAt });
  expect(readSavedGroups(userId, workspaceId).groups[0].selection.groupId).toBe(groupId);
  expect(setSavedGroupPinned(userId, workspaceId, groupId, true).groups[0].pinnedAt).toBe(pinned.pinnedAt);
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  expect(editGroupMembers(pinned, [itemA])).toBe(true);
  expect(findSavedGroup(userId, workspaceId, groupId)?.pinnedAt).toBe(pinned.pinnedAt);
  expect(setSavedGroupPinned(userId, workspaceId, groupId, false).saved).toBe(true);
  expect(findSavedGroup(userId, workspaceId, groupId)?.pinnedAt).toBeUndefined();
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  resetGroupProgress(selection);
  localStorage.removeItem(key);
});

test("group backups restore missing groups with retained progress without overwriting current groups", () => {
  localStorage.removeItem(key);
  resetGroupProgress(selection);
  const language = { id: workspaceId, user_id: userId } as Language;
  const secondGroupId = crypto.randomUUID();
  const secondSelection = { ...selection, groupId: secondGroupId, ids: [itemB] };
  expect(saveGroupSelection(selection)).toBe("saved");
  expect(saveGroupSelection(secondSelection)).toBe("saved");
  updateSavedGroupMetadata(userId, workspaceId, groupId, { name: "Nhóm sao lưu", category: "N1" });
  setSavedGroupPinned(userId, workspaceId, groupId, true);
  recordGroupProgress(selection, [itemA, itemB]);
  const original = makeGroupBackup(language);
  const text = JSON.stringify(original);
  expect(parseGroupBackup(text, language)).toEqual(original);
  expect(() => parseGroupBackup(text, { id: other, user_id: userId })).toThrow("scope");
  expect(() => parseGroupBackup("not JSON", language)).toThrow("format");
  expect(() => parseGroupBackup(JSON.stringify({ ...original, groups: [
    { ...original.groups[0], completed: [other] },
  ] }), language)).toThrow("format");
  expect(removeSavedGroup(userId, workspaceId, groupId).saved).toBe(true);
  resetGroupProgress(selection);
  updateSavedGroupMetadata(userId, workspaceId, secondGroupId, { name: "Tên hiện tại", category: "" });
  const plan = planGroupRestore(original, readSavedGroups(userId, workspaceId).groups, new Set([itemA]));
  expect(plan.existing).toBe(1);
  expect(plan.unavailable).toBe(1);
  expect(plan.groups[0].ids).toEqual([itemA]);
  expect(plan.groups[0].completed).toEqual([itemA]);
  expect(restoreGroupBackup(language, plan).saved).toBe(true);
  expect(findSavedGroup(userId, workspaceId, groupId)?.name).toBe("Nhóm sao lưu");
  expect(findSavedGroup(userId, workspaceId, groupId)?.pinnedAt).toBeDefined();
  expect(findSavedGroup(userId, workspaceId, secondGroupId)?.name).toBe("Tên hiện tại");
  expect(readGroupProgress(selection).completed).toEqual([itemA]);
  expect(() => restoreGroupBackup(language, plan)).toThrow("changed");
  expect(planGroupRestore(original, readSavedGroups(userId, workspaceId).groups, new Set([itemA])).groups).toHaveLength(0);
  resetGroupProgress(selection);
  resetGroupProgress(secondSelection);
  localStorage.removeItem(key);
});
