import { useState, type ReactNode, type FormEvent } from "react";
import { ErrorNotice } from "../feedback/Feedback";
export function Form({
  children,
  onSubmit,
  submit = "Lưu thay đổi",
}: {
  children: ReactNode;
  onSubmit: (form: FormData) => Promise<unknown>;
  submit?: string;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [done, setDone] = useState(false);
  async function handle(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    setDone(false);
    try {
      await onSubmit(data);
      setDone(true);
    } catch (err) {
      setError(err);
    } finally {
      setPending(false);
    }
  }
  return (
    <form onSubmit={handle} className="stack" aria-busy={pending}>
      {children}
      {!!error && <ErrorNotice error={error} />}
      <button className="primary" disabled={pending}>
        {pending ? "Đang lưu…" : submit}
      </button>
      {done && (
        <p className="success" role="status">
          Đã hoàn tất.
        </p>
      )}
    </form>
  );
}
export function Field({
  label,
  name,
  defaultValue = "",
  type = "text",
  required = true,
  min,
  max,
  autoComplete,
}: {
  label: string;
  name: string;
  defaultValue?: string | number;
  type?: string;
  required?: boolean;
  min?: number;
  max?: number;
  autoComplete?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        defaultValue={defaultValue}
        required={required}
        min={min}
        max={max}
        autoComplete={
          autoComplete ??
          (name === "password"
            ? "current-password"
            : name === "email"
              ? "email"
              : "off")
        }
      />
    </label>
  );
}
