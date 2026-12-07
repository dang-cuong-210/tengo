import { z } from "zod";
export const displayNameSchema = z
  .string()
  .trim()
  .min(1, "Vui lòng nhập tên.")
  .max(80, "Tên tối đa 80 ký tự.");
export const emailSchema = z.email("Email không hợp lệ.");
export const passwordSchema = z
  .string()
  .min(12, "Mật khẩu cần ít nhất 12 ký tự.")
  .max(128);
export const goalsSchema = z.object({
  daily_new_items_goal: z.coerce.number().int().min(1).max(100),
  daily_review_goal: z.coerce.number().int().min(1).max(500),
  daily_study_minutes: z.coerce.number().int().min(1).max(480),
  desired_retention: z.coerce.number().min(0.7).max(0.99),
});
export const languageSchema = z.object({
  language_code: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z]{2,8}(-[a-z0-9]{2,8})*$/,
      "Mã ngôn ngữ không hợp lệ (ví dụ ja, en, custom).",
    )
    .max(35),
  name: displayNameSchema,
  native_name: z.string().trim().min(1).max(80),
  proficiency_level: z.string().max(40),
});
export type LanguageInput = z.infer<typeof languageSchema>;
export type GoalInput = z.infer<typeof goalsSchema>;
export const defaultGoals: GoalInput = {
  daily_new_items_goal: 10,
  daily_review_goal: 20,
  daily_study_minutes: 15,
  desired_retention: 0.9,
};
