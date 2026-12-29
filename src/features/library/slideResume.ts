import { libraryIdSchema } from "../../lib/validation/knowledge";
import { slideIds, slideSource } from "./slideNavigation";

type Scope = { userId: string; workspaceId: string };
export type SlideResume = Scope & { itemId: string; returnTo: string; ids: string[] };
function key(scope: Scope) {
  return "tengo.library-slide.v1:" + scope.userId + ":" + scope.workspaceId;
}
export function readSlideResume(scope: Scope): SlideResume | undefined {
  try {
    const raw = localStorage.getItem(key(scope));
    if (!raw || raw.length > 16000) return;
    const value = JSON.parse(raw);
    if (!value || value.userId !== scope.userId || value.workspaceId !== scope.workspaceId ||
      !libraryIdSchema.safeParse(value.itemId).success) return;
    const source = slideSource(value.returnTo);
    if (!source || (source.type === "items" && source.filters.memorized)) return;
    const ids = slideIds(value.ids);
    if (!ids.includes(value.itemId)) return;
    return { ...scope, itemId: value.itemId, returnTo: source.returnTo, ids };
  } catch {
    return undefined;
  }
}
export function saveSlideResume(scope: Scope, itemId: string, returnTo: string, ids: string[]) {
  const source = slideSource(returnTo), windowIds = slideIds(ids);
  if (!libraryIdSchema.safeParse(itemId).success || !source ||
    (source.type === "items" && source.filters.memorized) || !windowIds.includes(itemId)) return;
  try {
    localStorage.setItem(key(scope), JSON.stringify({ ...scope, itemId, returnTo: source.returnTo, ids: windowIds }));
  } catch {
    // Browsing is still available when storage is blocked or full.
  }
}
export function clearSlideResume(scope: Scope) {
  try {
    localStorage.removeItem(key(scope));
    return true;
  } catch {
    return false;
  }
}
