import { useState } from "react";
import { useNavigate, Navigate } from "react-router-dom";
import { useWorkspace, useWorkspaceAction } from "../../hooks/useWorkspace";
import { useAuth } from "../../app/providers/AuthProvider";
import { workspaceService } from "../../services/workspace";
import { Form } from "../../components/ui/Form";
import { GoalFields, parseGoals, suggestions } from "../languages/LanguageForm";
import {
  languageSchema,
  type LanguageInput,
} from "../../lib/validation/schemas";
import { Wordmark } from "../../components/navigation/Navigation";
interface Draft {
  name: string;
  selected: string[];
  active: string;
  level: string;
  customCode: string;
  customName: string;
  customNative: string;
  daily_new_items_goal: number;
  daily_review_goal: number;
  daily_study_minutes: number;
}
const initial: Draft = {
  name: "",
  selected: [],
  active: "",
  level: "",
  customCode: "",
  customName: "",
  customNative: "",
  daily_new_items_goal: 10,
  daily_review_goal: 20,
  daily_study_minutes: 15,
};
export function Onboarding() {
  const { session } = useAuth();
  const { data } = useWorkspace();
  const navigate = useNavigate();
  const key = `tengo-onboarding-v1:${session?.user.id}`;
  const [draft, setDraft] = useState<Draft>(() => {
    try {
      return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? "{}") };
    } catch {
      return initial;
    }
  });
  const finish = useWorkspaceAction(async (form: FormData) => {
    const selected = draft.selected.map((code) => {
      const s = suggestions.find((s) => s[0] === code)!;
      return languageSchema.parse({
        language_code: s[0],
        name: s[1],
        native_name: s[2],
        proficiency_level: draft.level,
      });
    });
    if (draft.customCode)
      selected.push(
        languageSchema.parse({
          language_code: draft.customCode,
          name: draft.customName,
          native_name: draft.customNative,
          proficiency_level: draft.level,
        }),
      );
    if (!selected.length) throw new Error("select");
    const active = draft.active || selected[0].language_code;
    await workspaceService.complete(
      String(form.get("name")),
      selected as LanguageInput[],
      parseGoals(form),
      active,
    );
    localStorage.removeItem(key);
  });
  function patch(value: Partial<Draft>) {
    setDraft((prev) => {
      const next = { ...prev, ...value };
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    });
  }
  if (data?.profile.display_name) return <Navigate to="/dashboard" replace />;
  return (
    <main className="onboarding">
      <Wordmark />
      <header className="page-heading">
        <p className="eyebrow">BƯỚC ĐẦU TIÊN · THEO NHỊP CỦA BẠN</p>
        <h1>Mở cánh cửa ngôn ngữ.</h1>
        <p>
          Thiết lập không gian học riêng. Bản nháp được giữ trên thiết bị khi
          tải lại.
        </p>
      </header>
      <section className="card">
        <Form
          submit="Bắt đầu hành trình"
          onSubmit={async (form) => {
            await finish.mutateAsync(form);
            navigate("/dashboard", { replace: true });
          }}
        >
          <label>
            1. Tên hiển thị
            <input
              name="name"
              value={draft.name}
              maxLength={80}
              required
              onChange={(e) => patch({ name: e.target.value })}
            />
          </label>
          <fieldset>
            <legend>2. Bạn muốn học ngôn ngữ nào?</legend>
            <div className="language-options">
              {suggestions.map(([code, name, native]) => (
                <label
                  className={draft.selected.includes(code) ? "selected" : ""}
                  key={code}
                >
                  <input
                    type="checkbox"
                    checked={draft.selected.includes(code)}
                    onChange={(e) =>
                      patch({
                        selected: e.target.checked
                          ? [...draft.selected, code]
                          : draft.selected.filter((s) => s !== code),
                        active: "",
                      })
                    }
                  />
                  <span>
                    {native}
                    <small>{name}</small>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <details>
            <summary>Thêm ngôn ngữ tùy chỉnh</summary>
            <div className="form-grid">
              {(
                [
                  ["customCode", "Mã ngôn ngữ"],
                  ["customName", "Tên hiển thị"],
                  ["customNative", "Tên bản ngữ"],
                ] as const
              ).map(([k, label]) => (
                <label key={k}>
                  {label}
                  <input
                    value={draft[k]}
                    onChange={(e) => patch({ [k]: e.target.value })}
                  />
                </label>
              ))}
            </div>
          </details>
          <label>
            3. Trình độ hiện tại (tùy chọn)
            <input
              value={draft.level}
              maxLength={40}
              onChange={(e) => patch({ level: e.target.value })}
              placeholder="Ví dụ: Mới bắt đầu, N5, A1"
            />
          </label>
          <fieldset
            onChange={(e) => {
              const target = e.target;
              if (target instanceof HTMLInputElement)
                patch({ [target.name]: Number(target.value) });
            }}
          >
            <legend>4. Mục tiêu hằng ngày</legend>
            <GoalFields goals={{ ...draft, desired_retention: 0.9 }} />
          </fieldset>
          <label>
            5. Workspace mặc định
            <select
              required
              value={draft.active}
              onChange={(e) => patch({ active: e.target.value })}
            >
              <option value="">Chọn workspace mặc định</option>
              {draft.selected.map((code) => (
                <option key={code} value={code}>
                  {suggestions.find((s) => s[0] === code)?.[1]}
                </option>
              ))}
              {draft.customCode && (
                <option value={draft.customCode}>
                  {draft.customName || draft.customCode}
                </option>
              )}
            </select>
          </label>
          <p className="muted">
            Mục tiêu ban đầu áp dụng cho các ngôn ngữ đã chọn; bạn có thể chỉnh
            riêng trong Cài đặt.
          </p>
        </Form>
      </section>
    </main>
  );
}
