import { test, expect } from "vitest";
import { readLibrarySelection } from "./librarySelection";

const userId = "11111111-1111-4111-8111-111111111111";
const workspaceId = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const itemId = "44444444-4444-4444-8444-444444444444";
const valid = { userId, workspaceId, ids: [itemId] };
test("library practice permits only a valid, bounded and scoped selection", () => {
  expect(readLibrarySelection({ librarySelection: valid }, userId, workspaceId)).toEqual(valid);
  expect(readLibrarySelection(undefined, userId, workspaceId)).toBeNull();
  expect(readLibrarySelection({ librarySelection: valid }, other, workspaceId)).toBeNull();
  expect(readLibrarySelection({ librarySelection: valid }, userId, other)).toBeNull();
  for (const ids of [[], [itemId, itemId], ["bad id"], Array.from({ length: 1001 }, () => crypto.randomUUID())]) {
    expect(readLibrarySelection({ librarySelection: { ...valid, ids } }, userId, workspaceId)).toBeNull();
  }
});
