import { meaningPreview } from "../library/catalog";
import type { KnowledgeItem } from "../../types/knowledge";
import type {
  PracticeQueue,
  ReviewCard,
  ReviewDirection,
} from "../../types/practice";

type Entry = Pick<
  ReviewCard,
  "id" | "knowledge_item_id" | "direction" | "state" | "suspended" | "due_at"
>;
export type Question = {
  item: KnowledgeItem;
  card?: Pick<
    ReviewCard,
    "id" | "revision" | "content_revision" | "suspended"
  > & { state: number };
  options?: string[];
};
export function plan<T extends Pick<KnowledgeItem, "id" | "updated_at">>(
  items: T[],
  cards: Entry[],
  queue: PracticeQueue,
  direction: ReviewDirection,
) {
  const byId = new Map(items.map((item) => [item.id, item]));
  const inventory = cards.filter(
    (c) => c.direction === direction && byId.has(c.knowledge_item_id),
  );
  const known = new Set(inventory.map((c) => c.knowledge_item_id));
  // Queue and inventory are separate reads; a new card may appear between them.
  for (const c of queue.cards)
    if (c.direction === direction) known.add(c.knowledge_item_id);
  const unseen = items.filter((item) => !known.has(item.id));
  const outdated = new Set(queue.needs_refresh);
  const active = inventory.filter((c) => !c.suspended);
  const refresh = active
    .filter((c) => outdated.has(c.id))
    .map((c) => ({
      id: c.id,
      revision: byId.get(c.knowledge_item_id)!.updated_at,
    }));
  const due = active.filter(
    (c) =>
      c.state !== 0 && Date.parse(c.due_at) <= Date.parse(queue.server_now),
  ).length;
  const fresh = unseen.length + active.filter((c) => c.state === 0).length;
  // Let the server rank scheduled cards, including same-day relearning.
  const ready: { item: T; card?: ReviewCard }[] = [];
  let remaining = queue.new_remaining;
  for (const card of queue.cards) {
    const item = byId.get(card.knowledge_item_id);
    if (
      !item ||
      card.direction !== direction ||
      card.suspended ||
      outdated.has(card.id) ||
      card.content_revision !== item.updated_at
    )
      continue;
    if (card.state === 0) {
      if (remaining <= 0) continue;
      remaining--;
    }
    ready.push({ item, card });
  }
  for (const item of unseen.slice(0, Math.max(0, remaining)))
    ready.push({ item });
  return { ready, due, fresh, refresh };
}
export function faces(item: KnowledgeItem, direction: ReviewDirection) {
  const pair = [item.title, meaningPreview(item)];
  return direction === "forward" ? pair : pair.reverse();
}
function shuffle<T>(values: T[]) {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}
const normalize = (s: string) =>
  s.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
export function quizPool(pool: KnowledgeItem[], direction: ReviewDirection) {
  const answers = new Map<string, string>();
  const valid = new Map<string, Set<string>>();
  for (const item of pool) {
    const [front, back] = faces(item, direction);
    const key = normalize(front),
      answer = normalize(back);
    if (!key || !answer) continue;
    answers.set(answer, back);
    if (!valid.has(key)) valid.set(key, new Set());
    valid.get(key)!.add(answer);
  }
  function available(item: KnowledgeItem) {
    const [front, back] = faces(item, direction);
    const key = normalize(front), answer = normalize(back);
    const correct = valid.get(key);
    return !!key && !!answer && !!correct && correct.has(answer) && answers.size - correct.size >= 3;
  }
  function build(items: KnowledgeItem[], count: number): Question[] {
    return shuffle(items.filter(available))
      .slice(0, count)
      .map((item) => {
        const [front, back] = faces(item, direction);
        const exclude = valid.get(normalize(front))!;
        const others = shuffle(
          [...answers].filter(([key]) => !exclude.has(key)),
        )
          .slice(0, 3)
          .map(([, label]) => label);
        return { item, options: shuffle([back, ...others]) };
      });
  }
  return { available, build };
}

/** Avoid duplicate prompts in a custom exam, even across knowledge kinds. */
export function uniqueQuizPrompts(items: KnowledgeItem[], direction: ReviewDirection) {
  const seen = new Set<string>();
  return items.filter(item => {
    const key = normalize(faces(item, direction)[0]);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
