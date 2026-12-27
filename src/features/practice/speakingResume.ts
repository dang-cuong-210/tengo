import { z } from "zod";
import { speakingPageSize } from "../../services/speaking";

export const speakingLastIndex = speakingPageSize * 20 - 1;
const classification = z.union([z.literal(""), z.uuid()]);
const cardId = z.string().max(40).refine(value => {
  const [id, example, ...extra] = value.split(":");
  return z.uuid().safeParse(id).success && extra.length === 0 &&
    (example === undefined || /^(?:[0-9]|1[0-9])$/.test(example));
});
const progressSchema = z.object({
  mode: z.enum(["words", "examples"]),
  favorites: z.boolean(),
  memorized: z.boolean(),
  level: classification,
  topic: classification,
  offset: z.number().int().min(0).max(1_000_000).refine(value => value % speakingPageSize === 0),
  index: z.number().int().min(0).max(speakingLastIndex),
  cardId: cardId.optional(),
}).strict();
const checkpointSchema = z.object({
  user: z.uuid(), language: z.uuid(), progress: progressSchema,
}).strict();
export type SpeakingProgress = z.infer<typeof progressSchema>;
type StorageAccess = Pick<Storage, "getItem" | "setItem">;

export function initialSpeakingProgress(): SpeakingProgress {
  return { mode: "words", favorites: false, memorized: false, level: "", topic: "", offset: 0, index: 0 };
}
function key(user: string, language: string) {
  return `tengo.speaking.v1:${user}:${language}`;
}
export function readSpeakingProgress(user: string, language: string, storage?: StorageAccess): SpeakingProgress | undefined {
  try {
    const raw = (storage ?? localStorage).getItem(key(user, language));
    if (!raw || raw.length > 3000) return;
    const checkpoint = checkpointSchema.parse(JSON.parse(raw));
    if (checkpoint.user === user && checkpoint.language === language) return checkpoint.progress;
  } catch { /* unavailable or invalid local checkpoint */ }
}
export function saveSpeakingProgress(user: string, language: string, progress: SpeakingProgress, storage?: StorageAccess): boolean {
  try {
    const checkpoint = checkpointSchema.parse({ user, language, progress });
    (storage ?? localStorage).setItem(key(user, language), JSON.stringify(checkpoint));
    return true;
  } catch { return false; }
}
// Prefer the same item if the page was reordered; otherwise use the nearest
// surviving position. No knowledge content or audio is persisted by this module.
export function speakingIndex(progress: SpeakingProgress, ids: readonly string[]) {
  if (!ids.length) return 0;
  const matching = progress.cardId ? ids.indexOf(progress.cardId) : -1;
  return matching >= 0 ? matching : Math.min(progress.index, ids.length - 1);
}
