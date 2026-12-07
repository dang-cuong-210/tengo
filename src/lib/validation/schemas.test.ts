import { describe, it, expect } from "vitest";
import { languageSchema, goalsSchema, passwordSchema } from "./schemas";
import { errorMessage } from "../../services/errors";
describe("validation", () => {
  it("normalizes language codes and rejects unsafe or empty input", () => {
    expect(
      languageSchema.parse({
        language_code: " JA ",
        name: "Japanese",
        native_name: "日本語",
        proficiency_level: "",
      }).language_code,
    ).toBe("ja");
    expect(
      languageSchema.safeParse({
        language_code: "../ja",
        name: "",
        native_name: "",
        proficiency_level: "",
      }).success,
    ).toBe(false);
  });
  it("enforces numeric goal bounds", () => {
    expect(
      goalsSchema.safeParse({
        daily_new_items_goal: 0,
        daily_review_goal: 20,
        daily_study_minutes: 15,
        desired_retention: 0.9,
      }).success,
    ).toBe(false);
  });
  it("requires a strong length without leaking internal errors", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
    expect(errorMessage(new Error("secret token stack"))).not.toContain(
      "secret",
    );
    expect(errorMessage({ code: "23505" })).toContain("đã tồn tại");
  });
});
