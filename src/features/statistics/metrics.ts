import { curve, FSRS7_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-7";
import { ALGORITHM_VERSION } from "../../lib/fsrs/version";
import type { StatisticsData } from "../../services/statistics";

const DAY = 86400000;
export type Period = "day" | "week" | "month";
export const shift = (date: string, n: number) =>
  new Date(Date.parse(date) + n * DAY).toISOString().slice(0, 10);
const monday = (day: string) =>
  shift(day, -((new Date(day).getUTCDay() + 6) % 7));
export function shortDate(day: string) {
  return day.slice(8) + "/" + day.slice(5, 7);
}
export function duration(ms: number) {
  if (ms < 1000 && ms > 0) return "<1 giây";
  const seconds = Math.floor(ms / 1000);
  if (seconds < 60) return seconds + " giây";
  const minutes = Math.floor(seconds / 60);
  return minutes < 60
    ? minutes + " phút " + (seconds % 60) + " giây"
    : Math.floor(minutes / 60) + " giờ " + (minutes % 60) + " phút";
}
export function activity(
  today: string,
  days: Map<string, number>,
  period: Period,
) {
  const length = { day: 7, week: 8, month: 6 }[period];
  return Array.from({ length }, (_, i) => {
    const offset = i - length + 1;
    const start =
      period === "day"
        ? shift(today, offset)
        : period === "week"
          ? shift(monday(today), offset * 7)
          : new Date(
              Date.UTC(+today.slice(0, 4), +today.slice(5, 7) - 1 + offset, 1),
            )
              .toISOString()
              .slice(0, 10);
    let value = 0;
    for (let d = start; d <= today; d = shift(d, 1)) {
      if (
        (period === "day" && d !== start) ||
        (period === "week" && d >= shift(start, 7)) ||
        (period === "month" && d.slice(0, 7) !== start.slice(0, 7))
      )
        break;
      value += days.get(d) ?? 0;
    }
    return {
      start,
      value,
      label:
        period === "month"
          ? start.slice(5, 7) + "/" + start.slice(2, 4)
          : shortDate(start),
    };
  });
}
export function summarize(
  data: StatisticsData,
  timezone: string,
  now: number,
  kind: string,
  ids?: Set<string>,
) {
  const formatter = new Intl.DateTimeFormat("sv-SE", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const date = (value: number) => formatter.format(value);
  const today = date(now);
  const items = new Map(
    data.items
      .filter((i) => (!kind || i.kind === kind) && (!ids || ids.has(i.id)))
      .map((i) => [i.id, i.updated_at]),
  );
  const states = new Map<string, number>();
  const forecast = Array<number>(30).fill(0);
  let learned = 0,
    due = 0,
    recallSum = 0,
    samples = 0;
  // Each direction has its own schedule. For the item distribution,
  // prioritize relearning, then learning, then review over an unused direction.
  const priority = [0, 2, 1, 3];
  for (const card of data.cards) {
    const id = card.knowledge_item_id;
    if (
      !items.has(id) ||
      card.suspended ||
      card.content_revision !== items.get(id) ||
      card.algorithm_version !== ALGORITHM_VERSION ||
      !card.state
    )
      continue;
    learned++;
    if (priority[card.state] > priority[states.get(id) ?? 0])
      states.set(id, card.state);
    const scheduled = Date.parse(card.due_at);
    if (scheduled <= now) due++;
    else {
      const index = (Date.parse(date(scheduled)) - Date.parse(today)) / DAY;
      if (index >= 0 && index < 30) forecast[index]++;
    }
    if (card.last_review_at && card.stability > 0 && card.stability_fast > 0) {
      const elapsed = Math.max(0, now - Date.parse(card.last_review_at)) / DAY;
      const { retrievability } = curve(FSRS7_DEFAULT_WEIGHTS, elapsed, {
        stability: card.stability,
        stabilityFast: card.stability_fast,
        difficulty: card.difficulty,
      });
      if (Number.isFinite(retrievability)) {
        recallSum += retrievability;
        samples++;
      }
    }
  }
  const distribution = [items.size - states.size, 0, 0, 0];
  for (const state of states.values()) distribution[state]++;
  const days = new Map<string, number>();
  const totals = new Map<
    string,
    { count: number; correct: number; ms: number }
  >();
  let count = 0,
    correct = 0,
    ms = 0;
  // Unfiltered history preserves past practice when an item is archived.
  const filtered = !!(ids || kind);
  for (const answer of data.answers) {
    if (filtered && !items.has(answer.knowledge_item_id)) continue;
    const day = date(Date.parse(answer.answered_at));
    days.set(day, (days.get(day) ?? 0) + 1);
    const row = totals.get(answer.session_id) ?? {
      count: 0,
      correct: 0,
      ms: 0,
    };
    row.count++;
    row.correct += Number(answer.is_correct);
    row.ms += answer.response_ms;
    totals.set(answer.session_id, row);
    count++;
    correct += Number(answer.is_correct);
    ms += answer.response_ms;
  }
  const history = data.sessions
    .filter((s) => !filtered || totals.has(s.id))
    .map((s) => ({
      ...s,
      ...(totals.get(s.id) ?? { count: 0, correct: 0, ms: 0 }),
    }));
  let streak = 0;
  for (
    let d = days.has(today) ? today : shift(today, -1);
    days.has(d);
    d = shift(d, -1)
  )
    streak++;
  const start = shift(monday(today), -11 * 7);
  const heatmap = Array.from({ length: 84 }, (_, i) => {
    const day = shift(start, i);
    return { day, value: days.get(day) ?? 0 };
  });
  return {
    today,
    total: items.size,
    learned,
    due,
    forecast,
    distribution,
    history,
    count,
    correct,
    ms,
    streak,
    days,
    heatmap,
    samples,
    recall: samples ? recallSum / samples : null,
  };
}
export type Metrics = ReturnType<typeof summarize>;
