import { libraryIdSchema, knowledgeKindSchema } from "../../lib/validation/knowledge";
import type { KnowledgeKind } from "../../types/knowledge";
import { readFilters } from "./filters";

export type SlideSource =
  | { type: "items"; kind?: KnowledgeKind; filters: ReturnType<typeof readFilters>; returnTo: string }
  | { type: "collection"; id: string; returnTo: string };

export function slideSource(value: unknown): SlideSource | null {
  if (typeof value !== "string" || value.length > 5000 || !value.startsWith("/library")) return null;
  try {
    const url = new URL(value, "https://tengo.local");
    if (url.origin !== "https://tengo.local" || url.hash) return null;
    const filters = readFilters(url.searchParams), category = url.pathname.match(/^\/library\/category\/([^/]+)$/);
    if (url.pathname === "/library" || category?.[1] === "all")
      return { type: "items", kind: filters.kind, filters, returnTo: url.pathname + url.search };
    if (category) {
      const kind = knowledgeKindSchema.safeParse(category[1]);
      return kind.success ? {type: "items", kind: kind.data, filters, returnTo: url.pathname + url.search} : null;
    }
    const collection = url.pathname.match(/^\/library\/collections\/([^/]+)$/);
    if (collection && libraryIdSchema.safeParse(collection[1]).success)
      return {type: "collection", id: collection[1], returnTo: url.pathname + url.search};
    return null;
  } catch { return null; }
}

export function slideIds(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.slice(0, 61).filter((id): id is string => libraryIdSchema.safeParse(id).success))] : [];
}
export function slideWindow(ids: string[], currentId: string) {
  const index = ids.indexOf(currentId);
  return index < 0 ? [] : ids.slice(Math.max(0, index - 30), index + 31);
}

export function adjacentId(ids: string[], currentId: string, direction: -1 | 1, previous: string[] = []) {
  const index = ids.indexOf(currentId);
  if (index >= 0) return ids[index + direction];
  // A user may memorize an item or change its classification while viewing it.
  // Keep moving among the surviving neighbors of the original visible list.
  const oldIndex = previous.indexOf(currentId);
  if (oldIndex < 0) return undefined;
  const live = new Set(ids);
  for (let i = oldIndex + direction; i >= 0 && i < previous.length; i += direction)
    if (live.has(previous[i])) return previous[i];
  return undefined;
}

// Fold Latin accents for Vietnamese and pinyin searches, preserving kana marks.
export function slideSearchKey(value: string) {
  return value.normalize("NFKC").toLowerCase().normalize("NFD")
    .replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .replace(/đ/g, "d").normalize("NFC").trim().replace(/\s+/g, " ");
}

export type SlideGesture = {x: number; y: number; time: number; id: number; cancelled?: boolean};
export function swipeDirection(start: SlideGesture, x: number, y: number, now: number): -1 | 1 | null {
  const dx = x - start.x, dy = y - start.y;
  if (start.cancelled || now - start.time > 850 || Math.abs(dx) < 56 ||
    Math.abs(dx) < Math.abs(dy) * 1.45) return null;
  return dx < 0 ? 1 : -1;
}
