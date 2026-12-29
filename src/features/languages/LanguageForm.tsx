import { Field, Form } from "../../components/ui/Form";
import {
  defaultGoals,
  goalsSchema,
  languageSchema,
  type GoalInput,
  type LanguageInput,
} from "../../lib/validation/schemas";
export const suggestions = [
  ["ja", "Japanese", "日本語"],
  ["zh", "Chinese", "中文"],
  ["en", "English", "English"],
  ["ko", "Korean", "한국어"],
  ["fr", "French", "Français"],
  ["es", "Spanish", "Español"],
  ["de", "German", "Deutsch"],
];
export function GoalFields({ goals = defaultGoals }: { goals?: GoalInput }) {
  return (
    <div className="form-grid">
      <Field
        label="Kiến thức mới / ngày"
        name="daily_new_items_goal"
        type="number"
        min={1}
        max={100}
        defaultValue={goals.daily_new_items_goal}
      />
      <Field
        label="Ôn tập / ngày"
        name="daily_review_goal"
        type="number"
        min={1}
        max={500}
        defaultValue={goals.daily_review_goal}
      />
      <Field
        label="Phút học / ngày"
        name="daily_study_minutes"
        type="number"
        min={1}
        max={480}
        defaultValue={goals.daily_study_minutes}
      />
    </div>
  );
}
export function parseGoals(data: FormData, fallbackRetention = defaultGoals.desired_retention): GoalInput {
  const percent = data.get("desired_retention_percent");
  return goalsSchema.parse({
    ...Object.fromEntries(data),
    desired_retention: percent === null ? fallbackRetention : Number(percent) / 100,
  });
}
export function LanguageForm({
  language,
  goals,
  onSave,
}: {
  language?: LanguageInput;
  goals?: GoalInput;
  onSave: (language: LanguageInput, goals: GoalInput) => Promise<unknown>;
}) {
  return (
    <Form
      onSubmit={(data) =>
        onSave(languageSchema.parse(Object.fromEntries(data)), parseGoals(data, goals?.desired_retention))
      }
    >
      <p className="muted">
        Gợi ý: {suggestions.map((s) => s[1]).join(", ")}. Bạn cũng có thể nhập
        ngôn ngữ tùy chỉnh.
      </p>
      <div className="form-grid">
        <Field
          name="language_code"
          label="Mã ngôn ngữ (ja, en…)"
          defaultValue={language?.language_code}
        />
        <Field name="name" label="Tên hiển thị" defaultValue={language?.name} />
        <Field
          name="native_name"
          label="Tên bản ngữ"
          defaultValue={language?.native_name}
        />
        <Field
          name="proficiency_level"
          label="Trình độ (tùy chọn)"
          required={false}
          defaultValue={language?.proficiency_level}
        />
      </div>
      <h3>Mục tiêu mỗi ngày</h3>
      <GoalFields goals={goals} />
      <h3>Ôn tập FSRS</h3>
      <label>
        Mục tiêu ghi nhớ FSRS (%)
        <input name="desired_retention_percent" type="number" min={70} max={99}
          step="any" inputMode="decimal" required
          defaultValue={Number(((goals?.desired_retention ?? defaultGoals.desired_retention) * 100).toFixed(8))}
          aria-describedby="fsrs-retention-hint" />
      </label>
      <p id="fsrs-retention-hint" className="muted">
        Mặc định 90%. Mức cao hơn thường làm tăng số lượt ôn. Thay đổi chỉ áp dụng khi ôn các thẻ tiếp theo, không đặt lại tiến độ hoặc lịch ôn hiện có.
      </p>
    </Form>
  );
}
