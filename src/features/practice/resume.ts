import { z } from "zod";
import { ratingSchema } from "../../lib/validation/practice";
import type { Language } from "../../types/domain";
import { knowledgeService } from "../../services/knowledge";
import type { Run } from "./Round";
import { groupIdSchema } from "./librarySelection";

const cardSchema = z.object({
  id: z.uuid(),
  revision: z.number().int().nonnegative(),
  content_revision: z.string(),
  state: z.number(),
  suspended: z.boolean(),
});
const answerSchema = z.object({
  requestId: z.uuid(),
  ms: z.number().int().min(0).max(3600000),
  rating: ratingSchema.optional(),
  choice: z.string().optional(),
  card: cardSchema.optional(),
});
export type Answer = z.infer<typeof answerSchema>;
const schema = z
  .object({
    user: z.uuid(),
    workspace: z.uuid(),
    id: z.uuid(),
    mode: z.enum(["fsrs", "manual"]),
    groupId: groupIdSchema.optional(),
    exam: z.boolean().optional(),
    deadlineAt: z.number().int().positive().optional(),
    examResponses: z.array(z.object({ index: z.number().int().nonnegative(), choice: z.string() })).max(50).optional(),
    direction: z.enum(["forward", "reverse"]),
    index: z.number().int().nonnegative(),
    flipped: z.boolean(),
    answer: answerSchema.optional(),
    confirmed: z.boolean(),
    questions: z
      .array(
        z.object({
          id: z.uuid(),
          version: z.string(),
          requestId: z.uuid(),
          options: z.array(z.string()).length(4).optional(),
          card: cardSchema.optional(),
        }),
      )
      .min(1)
      .max(50),
  })
  .refine(
    (s) =>
      s.index < s.questions.length &&
      (!s.confirmed || s.answer) &&
      (!s.groupId || s.mode === "manual") &&
      s.questions.every((q) => !!q.options === (s.mode === "manual")) &&
      (!s.exam
        ? !s.examResponses?.length && s.deadlineAt === undefined
        : s.mode === "manual" && !!s.examResponses &&
          s.examResponses.length === s.index + Number(s.confirmed) &&
          new Set(s.examResponses.map(response => response.index)).size === s.examResponses.length &&
          s.examResponses.every(response =>
            response.index <= s.index &&
            (response.index < s.index || (s.confirmed && response.choice === s.answer?.choice)) &&
            s.questions[response.index]?.options?.includes(response.choice))),

  );
export type Snapshot = z.infer<typeof schema>;
export function initial(run: Run): Snapshot {
  return schema.parse({
    user: run.language.user_id,
    workspace: run.language.id,
    id: run.id,
    direction: run.direction,
    mode: run.mode,
    groupId: run.groupId,
    ...(run.exam ? { exam: true, examResponses: [],
      ...(run.examMinutes ? { deadlineAt: Date.now() + run.examMinutes * 60_000 } : {}),
    } : {}),
    index: 0,
    flipped: false,
    confirmed: false,
    questions: run.questions.map(({ item, card, options }) => ({
      id: item.id,
      version: item.updated_at,
      requestId: crypto.randomUUID(),
      card,
      options,
    })),
  });
}
function key(l: Language) {
  return "tengo.practice.v1:" + l.user_id + ":" + l.id;
}
export function read(l: Language) {
  try {
    const raw = localStorage.getItem(key(l));
    if (!raw) return;
    const s = schema.parse(JSON.parse(raw));
    if (s.user === l.user_id && s.workspace === l.id) return s;
  } catch {
    return undefined;
  }
}
export function write(l: Language, s: Snapshot) {
  try {
    if (s.user !== l.user_id || s.workspace !== l.id) return false;
    localStorage.setItem(key(l), JSON.stringify(s));
    return true;
  } catch {
    return false;
  }
}
export function clear(l: Language, id: string) {
  try {
    if (read(l)?.id === id) localStorage.removeItem(key(l));
  } catch {
    return;
  }
}
export async function restore(l: Language, s: Snapshot): Promise<Run> {
  if (s.user !== l.user_id || s.workspace !== l.id) throw Error("scope");
  const rows = await knowledgeService.getMany(
    l.id,
    s.questions.map((q) => q.id),
  );
  const items = new Map(rows.map((item) => [item.id, item]));
  const questions = s.questions.map((q) => {
    const item = items.get(q.id);
    if (
      !item ||
      item.updated_at !== q.version ||
      item.language_id !== l.id ||
      item.user_id !== l.user_id
    )
      throw Error("changed");
    return { item, card: q.card, options: q.options };
  });
  return {
    id: s.id,
    language: l,
    mode: s.mode,
    groupId: s.groupId,
    exam: s.exam,
    direction: s.direction,
    questions,
    checkpoint: s,
  };
}
