import { describe, expect, it } from "vitest";
import { parseGoals } from "./LanguageForm";

function goals(percent?: string) {
  const data = new FormData();
  data.set("daily_new_items_goal", "10");
  data.set("daily_review_goal", "20");
  data.set("daily_study_minutes", "15");
  if (percent !== undefined) data.set("desired_retention_percent", percent);
  return data;
}

describe("FSRS retention setting", () => {
  it("keeps onboarding at 90% and preserves a supplied fallback", () => {
    expect(parseGoals(goals()).desired_retention).toBe(0.9);
    expect(parseGoals(goals(), 0.87).desired_retention).toBe(0.87);
  });
  it("converts percentages and enforces the existing scheduler limits", () => {
    for (const [value, expected] of [["70", 0.7], ["95", 0.95], ["99", 0.99]] as const) {
      expect(parseGoals(goals(value)).desired_retention).toBe(expected);
    }
    for (const value of ["69", "100", "", "wrong"]) expect(() => parseGoals(goals(value))).toThrow();
  });
});
