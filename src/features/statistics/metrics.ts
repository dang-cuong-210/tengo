import { curve, FSRS7_DEFAULT_WEIGHTS } from "ts-fsrs/models/fsrs-7";
import type { Summary } from "../../services/statistics";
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
export function aggregate(raw: Summary) {
  const { today } = raw;
  const days = new Map(Object.entries(raw.days));
  const count = Array.from(days.values()).reduce((a, b) => a + b, 0);
  const forecast = Array.from({ length: 30 }, (_, i) => raw.forecast[i] ?? 0);
  let samples = 0,
    sum = 0;
  for (const [elapsed, stability, stabilityFast, difficulty, n] of raw.memory) {
    const { retrievability } = curve(
      FSRS7_DEFAULT_WEIGHTS,
      Math.max(0, elapsed) / 86400,
      { stability, stabilityFast, difficulty },
    );
    if (Number.isFinite(retrievability)) {
      samples += n;
      sum += n * retrievability;
    }
  }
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
    ...raw,
    days,
    forecast,
    count,
    streak,
    heatmap,
    samples,
    recall: samples ? sum / samples : null,
  };
}
export type Metrics = ReturnType<typeof aggregate>;
