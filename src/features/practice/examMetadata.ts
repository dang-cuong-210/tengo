import { z } from "zod";
import type { Language } from "../../types/domain";

const entry = z.object({ id: z.uuid(), total: z.number().int().min(1).max(50) });
const entries = z.array(entry).max(500);
type Entry = z.infer<typeof entry>;
function key(language: Language) {
  return "tengo.exam.history.v1:" + language.user_id + ":" + language.id;
}
export function examMetadata(language: Language): Map<string, number> {
  try {
    const data = entries.parse(JSON.parse(localStorage.getItem(key(language)) ?? "[]"));
    return new Map(data.map(row => [row.id, row.total]));
  } catch {
    return new Map();
  }
}
/** Preserve question count only. Scores/answer correctness remain server authoritative. */
export function recordExam(language: Language, id: string, total: number) {
  try {
    const value = entry.parse({ id, total });
    const current: Entry[] = Array.from(examMetadata(language), ([id, total]) => ({ id, total }));
    if (current.some(row => row.id === id)) return;
    localStorage.setItem(key(language), JSON.stringify([value, ...current].slice(0, 500)));
  } catch {
    // The synchronized manual session is still available when storage is unavailable.
  }
}
