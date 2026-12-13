import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, RotateCw } from "lucide-react";
import type { Language } from "../../types/domain";
import type {
  PracticeMode,
  ReviewDirection,
  ReviewRating,
} from "../../types/practice";
import { practiceService as service } from "../../services/practice";
import { categories, reading } from "../library/catalog";
import { faces, type Question } from "./deck";

export interface Run {
  id: string;
  language: Language;
  mode: PracticeMode;
  direction: ReviewDirection;
  questions: Question[];
}
const ratings = ["Again", "Hard", "Good", "Easy"] as const;
const grades = [1, 2, 3, 4] as const;
type Answer = {
  rating?: ReviewRating;
  choice?: string;
  ms: number;
  requestId: string;
};
function saveAnswer(run: Run, q: Question, answer: Answer) {
  const id = run.language.id;
  const common = {
    session_id: run.id,
    response_ms: answer.ms,
    request_id: answer.requestId,
  };
  // Capture the exact card revision for retries, even if the first response was lost.
  let card = q.card;
  return async () => {
    if (run.mode === "manual") {
      await service.manualAnswer(id, {
        ...common,
        knowledge_item_id: q.item.id,
        is_correct: answer.choice === faces(q.item, run.direction)[1],
      });
      return;
    }
    if (!card) card = await service.ensureCard(id, q.item.id, run.direction);
    if (
      !answer.rating ||
      card.content_revision !== q.item.updated_at ||
      (!q.card && card.state !== 0) ||
      card.suspended
    )
      throw new Error("Thẻ đã thay đổi. Kết thúc phiên để tải lại lịch ôn.");
    await service.review(id, {
      ...common,
      language_id: id,
      card_id: card.id,
      expected_revision: card.revision,
      rating: answer.rating,
    });
  };
}
export function Round({ run, onDone }: { run: Run; onDone: () => void }) {
  const [index, setIndex] = useState(0);
  const cache = useQueryClient();
  const { language, id, mode, questions } = run;
  const start = useQuery({
    queryKey: ["session", language.user_id, language.id, id],
    queryFn: () => service.start(language.id, id, mode),
    staleTime: Infinity,
    retry: 1,
  });
  const end = useMutation({
    mutationFn: () => service.finish(language.id, id),
    onSuccess: () =>
      cache.invalidateQueries({
        queryKey: ["practice", language.user_id, language.id],
      }),
  });
  const result = end.data;
  if (result)
    return (
      <section className="card practice-summary">
        <CircleCheck size={42} />
        <h2>Tổng kết phiên</h2>
        <p>
          {language.name} · {mode === "manual" ? "Trắc nghiệm" : "Flashcard"}
        </p>
        <strong>
          {result.answer_count} / {questions.length} câu
        </strong>
        <p>
          {result.correct_count}{" "}
          {mode === "manual" ? "câu đúng" : "thẻ nhớ được"} ·{" "}
          {result.accuracy === null
            ? "Chưa có đánh giá"
            : Math.round(result.accuracy * 100) + "%"}{" "}
          · {Math.round(result.total_response_ms / 1000)} giây
        </p>
        <p>
          {!result.answer_count
            ? "Phiên đã kết thúc."
            : mode === "manual"
              ? "Đã lưu kết quả. Lịch FSRS không thay đổi."
              : "Đã lưu kết quả và cập nhật lịch ôn FSRS."}
        </p>
        <button className="primary" onClick={onDone}>
          Về trang luyện tập
        </button>
      </section>
    );
  if (start.isError)
    return (
      <div role="alert">
        Chưa thể mở phiên.{" "}
        <button onClick={() => void start.refetch()}>Thử lại</button>
        <button onClick={onDone}>Quay lại</button>
      </div>
    );
  if (!start.data) return <p role="status">Đang mở phiên…</p>;
  return (
    <>
      {end.isError && (
        <p role="alert">
          Chưa thể kết thúc phiên. Các câu đã lưu vẫn được giữ lại.
        </p>
      )}
      <Turn
        key={index}
        run={run}
        index={index}
        finishing={end.isPending}
        finish={() => end.mutate()}
        next={() => setIndex(index + 1)}
      />
    </>
  );
}
function Turn({
  run,
  index,
  finishing,
  finish,
  next,
}: {
  run: Run;
  index: number;
  finishing: boolean;
  finish: () => void;
  next: () => void;
}) {
  const question = run.questions[index];
  const { item, options } = question;
  const [front, back] = faces(item, run.direction);
  const [flipped, flip] = useState(false);
  const [since] = useState(() => performance.now());
  const [selection, setSelection] = useState<Answer>();
  const save = useMutation({
    mutationFn: (send: () => Promise<void>) => send(),
  });
  const busy = save.isPending || finishing;
  const done = save.isSuccess;
  const total = run.questions.length;
  const last = index === total - 1;
  function answer(at: number, value: Pick<Answer, "choice" | "rating">) {
    if (selection || busy) return;
    const entry = {
      ...value,
      ms: Math.min(3600000, Math.max(0, Math.round(at - since))),
      requestId: crypto.randomUUID(),
    };
    setSelection(entry);
    save.mutate(saveAnswer(run, question, entry));
  }
  return (
    <section className="practice-turn">
      <div className="practice-row">
        <span>
          {run.language.name} · {categories[item.kind].label}
        </span>
        <span aria-live="polite">
          Câu {index + 1} / {total}
        </span>
      </div>
      <progress
        aria-label="Tiến độ phiên"
        value={index + Number(done)}
        max={total}
      />
      {options ? (
        <>
          <div className="card practice-face">
            <span>Chọn đáp án đúng</span>
            <strong>{front}</strong>
          </div>
          <div className="practice-pair">
            {options.map((option, i) => (
              <button
                key={option}
                disabled={!!selection || busy}
                className={
                  done && option === back
                    ? "right"
                    : selection?.choice === option
                      ? "picked"
                      : ""
                }
                onClick={(event) => answer(event.timeStamp, { choice: option })}
              >
                {String.fromCharCode(65 + i)} · {option}
              </button>
            ))}
          </div>
          {done && (
            <p role="status">
              {selection?.choice === back
                ? "Chính xác!"
                : "Chưa đúng. Đáp án là " + back}
            </p>
          )}
        </>
      ) : (
        <>
          <button
            type="button"
            className="card practice-face"
            onClick={() => flip(!flipped)}
            aria-pressed={flipped}
          >
            <span>{flipped ? "Mặt sau" : "Mặt trước"}</span>
            <strong>{flipped ? back : front}</strong>
            {flipped && reading(item) && <span>{reading(item)}</span>}
            <span>
              <RotateCw size={16} />
              {flipped ? "Xem mặt trước" : "Lật thẻ"}
            </span>
          </button>
          {flipped && !selection && (
            <>
              <h2>Bạn nhớ đến đâu?</h2>
              <div className="practice-ratings">
                {grades.map((n) => (
                  <button
                    disabled={busy}
                    key={n}
                    onClick={(event) => answer(event.timeStamp, { rating: n })}
                  >
                    {ratings[n - 1]}
                    <small>{["Quên", "Khó", "Nhớ", "Dễ"][n - 1]}</small>
                  </button>
                ))}
              </div>
            </>
          )}
          {done && selection?.rating && (
            <p role="status">
              {ratings[selection.rating - 1]} · Đã cập nhật lịch ôn
            </p>
          )}
        </>
      )}
      {busy && <p role="status">Đang lưu…</p>}
      {save.isError && (
        <div role="alert">
          {/^(Thẻ đã|Không thể ghi nhận|Phiên đăng|Bạn không có quyền)/.test(
            save.error.message,
          )
            ? save.error.message
            : "Chưa xác nhận được kết quả. Kiểm tra kết nối và thử lại."}{" "}
          <button disabled={busy} onClick={() => save.mutate(save.variables)}>
            Thử lưu lại
          </button>
        </div>
      )}
      {done && (
        <button
          className="primary"
          disabled={busy}
          onClick={last ? finish : next}
        >
          {last ? "Xem tổng kết" : "Câu tiếp theo"}
        </button>
      )}
      {!(done && last) && (
        <button
          disabled={busy}
          onClick={() => {
            if (window.confirm("Kết thúc sớm và xem các câu đã lưu?")) finish();
          }}
        >
          Kết thúc sớm
        </button>
      )}
    </section>
  );
}
