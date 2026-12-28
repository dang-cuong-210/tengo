import { SpeakButton } from "../speech/SpeakButton";
import { useState, useRef, useEffect, type TouchEvent } from "react";
import {
  clear,
  initial,
  read,
  write,
  type Snapshot,
  type Answer,
} from "./resume";
import { refreshStatistics } from "../../hooks/useStatistics";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { CircleCheck, RotateCw, Timer, ChevronRight } from "lucide-react";
import { swipeDirection, type SlideGesture } from "../library/slideNavigation";
import { secondsRemaining, formatRemaining, deadlinePassed } from "./examClock";
import { recordExam } from "./examMetadata";
import { recordGroupProgress } from "./groupProgress";
import type { Language } from "../../types/domain";
import type { PracticeMode, ReviewDirection } from "../../types/practice";
import { practiceService as service } from "../../services/practice";
import { categories, reading } from "../library/catalog";
import { faces, type Question } from "./deck";

export interface Run {
  id: string;
  language: Language;
  mode: PracticeMode;
  groupId?: string;
  exam?: boolean;
  examMinutes?: number;
  direction: ReviewDirection;
  questions: Question[];
  checkpoint?: Snapshot;
}
const ratings = ["Again", "Hard", "Good", "Easy"] as const;
const grades = [1, 2, 3, 4] as const;
type Update = (patch: Partial<Snapshot>) => void;
function saveAnswer(run: Run, q: Question, answer: Answer, persist: Update) {
  const id = run.language.id;
  const common = {
    session_id: run.id,
    response_ms: answer.ms,
    request_id: answer.requestId,
  };
  // Capture the exact card revision for retries, even if the first response was lost.
  let card = answer.card ?? q.card;
  return async () => {
    if (run.mode === "manual") {
      await service.manualAnswer(id, {
        ...common,
        knowledge_item_id: q.item.id,
        is_correct: answer.choice === faces(q.item, run.direction)[1],
      });
      return;
    }
    if (!card) {
      const {
        id: cardId,
        state,
        suspended,
        revision,
        content_revision,
      } = await service.ensureCard(id, q.item.id, run.direction);
      card = { id: cardId, state, suspended, revision, content_revision };
      persist({ answer: { ...answer, card } });
    }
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
export function Round({ run, onDone, onRetry, onDoneLabel = "Về trang luyện tập" }: {
  run: Run;
  onDone: () => void;
  onRetry?: () => void;
  onDoneLabel?: string;
}) {
  const [snapshot, setSnapshot] = useState(
    () => run.checkpoint ?? initial(run),
  );
  const current = useRef(snapshot);
  const index = snapshot.index;
  const deadline = snapshot.deadlineAt;
  const [remaining, setRemaining] = useState(() => secondsRemaining(deadline, Date.now()));
  const expired = remaining === 0;
  const autoSubmitted = useRef(false);
  useEffect(() => {
    if (deadline === undefined) return;
    const tick = () => {
      const seconds = secondsRemaining(deadline, Date.now())!;
      setRemaining(previous => Math.min(previous ?? seconds, seconds));
      if (seconds === 0) window.clearInterval(interval);
    };
    const interval = window.setInterval(tick, 250);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [deadline]);
  const [limited, setLimited] = useState(false);
  const [groupSaved, setGroupSaved] = useState(true);
  const [offline, setOffline] = useState(() => !navigator.onLine);
  useEffect(() => {
    const update = () => setOffline(!navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    if (!run.checkpoint) setLimited(!write(run.language, current.current));
    // A restored checkpoint proves which previous questions were acknowledged.
    if (run.groupId && run.mode === "manual" && run.checkpoint) {
      const acknowledged = run.checkpoint.questions.slice(0, run.checkpoint.index + Number(run.checkpoint.confirmed));
      if (acknowledged.length) setGroupSaved(recordGroupProgress({
        userId: run.language.user_id, workspaceId: run.language.id, groupId: run.groupId,
      }, acknowledged.map(question => question.id)).saved);
    }
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, [run]);
  function persist(patch: Partial<Snapshot>) {
    const latest = read(run.language);
    if (
      latest &&
      (latest.id !== run.id ||
        latest.index > current.current.index ||
        (latest.index === current.current.index &&
          latest.answer &&
          !current.current.answer))
    ) {
      window.alert("Phiên đã thay đổi. Hãy tải lại để tiếp tục.");
      return;
    }
    const next = { ...current.current, ...patch };
    current.current = next;
    setSnapshot(next);
    setLimited(!write(run.language, next));
    if (run.groupId && run.mode === "manual" && patch.confirmed === true) {
      setGroupSaved(recordGroupProgress({
        userId: run.language.user_id, workspaceId: run.language.id, groupId: run.groupId,
      }, [next.questions[next.index].id]).saved);
    }
  }
  const cache = useQueryClient();
  const { language, id, mode, questions } = run;
  const start = useQuery({
    queryKey: ["session", language.user_id, language.id, id],
    queryFn: async () => {
      const session = await service.start(language.id, id, mode);
      if (run.exam && session.id === id) recordExam(language, id, questions.length);
      if (session.ended_at) clear(language, id);
      return session;
    },
    staleTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: 1,
  });
  const end = useMutation({
    networkMode: "always",
    mutationFn: () => service.finish(language.id, id),
    onSuccess: () => {
      clear(language, id);
      refreshStatistics(cache, language);
      return cache.invalidateQueries({
        queryKey: ["practice", language.user_id, language.id],
      });
    },
  });
  const result = end.data ?? (start.data?.ended_at ? start.data : undefined);
  const canFinish = !snapshot.answer || snapshot.confirmed;
  const { mutate: submit, isIdle: waiting } = end;
  // The deadline never discards a response selected before expiry. Wait for
  // its idempotent save before finishing, and allow retry if offline.
  useEffect(() => {
    if (!expired || !start.data || start.data.ended_at || result || !canFinish || !waiting || autoSubmitted.current) return;
    autoSubmitted.current = true;
    const latest = read(language);
    if (latest && (latest.id !== id || latest.index !== snapshot.index ||
      (!!latest.answer && !latest.confirmed) || (!!latest.answer && !snapshot.answer))) {
      window.alert("Phiên đã thay đổi ở cửa sổ khác. Vui lòng tải lại để nộp bài.");
      return;
    }
    submit();
  }, [expired, start.data, result, canFinish, waiting, language, id, snapshot.index, snapshot.answer, submit]);
  const canRetry = !!result && mode === "manual" && result.answer_count > result.correct_count && !!onRetry;
  if (result)
    return (
      <section className="card practice-summary">
        <CircleCheck size={42} />
        <h2>{run.exam ? "Kết quả kiểm tra" : "Tổng kết phiên"}</h2>
        <p>
          {language.name} · {run.exam ? "Kiểm tra" : mode === "manual" ? "Trắc nghiệm" : "Flashcard"}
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
        {run.exam && <>
          <p className="exam-grade">Điểm toàn đề: {result.correct_count}/{questions.length} · {Math.round(result.correct_count / questions.length * 100)}%</p>
          {result.answer_count < questions.length && <p className="practice-hint">Chưa trả lời {questions.length - result.answer_count} câu.</p>}
          <ExamReview run={run} snapshot={snapshot} answerCount={result.answer_count} />
        </>}
        {!groupSaved && <p role="alert"> Tiến độ nhóm chưa lưu được trên thiết bị. Các đáp án đã xác nhận vẫn được lưu trên máy chủ.</p>}
        {canRetry && (
          <button className={run.groupId ? undefined : "primary"} onClick={onRetry}>
            Ôn lại câu sai
          </button>
        )}
        <button className={canRetry && !run.groupId ? undefined : "primary"} onClick={onDone}>
          {onDoneLabel}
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
  if (!start.data || start.isFetching)
    return (
      <p role="status">
        {offline ? "Đang chờ kết nối để mở phiên…" : "Đang mở phiên…"}
      </p>
    );
  return (
    <>
      {offline && (
        <p role="status">Mất kết nối. Hãy thử lưu lại khi có mạng.</p>
      )}
      {!groupSaved && <p role="alert">Không lưu được tiến độ nhóm trên thiết bị. Giữ trang này mở để tiếp tục nhóm.</p>}
      {limited && (
        <p role="alert">
          Không lưu được phiên trên thiết bị. Hãy giữ trang này mở cho đến khi
          đồng bộ xong.
        </p>
      )}
      {end.isError && (
        <p role="alert">
          Chưa thể kết thúc phiên. Các câu đã lưu vẫn được giữ lại.
        </p>
      )}
      {remaining !== undefined && <div className={expired ? "card exam-clock expired" : "card exam-clock"}>
        <span><Timer size={19} aria-hidden="true" /> Thời gian còn lại</span>
        <strong role="timer" aria-label="Thời gian còn lại">{formatRemaining(remaining)}</strong>
      </div>}
      {expired && <p role="status">{canFinish ? "Hết giờ. Đang nộp bài…" : "Hết giờ. Hãy đồng bộ câu đã chọn để hoàn tất bài kiểm tra."}</p>}
      {expired && end.isError && canFinish && <button type="button" className="primary" onClick={() => submit()}>Thử nộp lại</button>}
      <Turn
        key={index}
        run={run}
        index={index}
        finishing={end.isPending}
        expired={expired}
        finish={() => end.mutate()}
        snapshot={snapshot}
        persist={persist}
        next={() => {
          persist({
            index: index + 1,
            answer: undefined,
            confirmed: false,
            flipped: false,
          });
          window.scrollTo(0, 0);
        }}
      />
    </>
  );
}
function ExamReview({ run, snapshot, answerCount }: { run: Run; snapshot: Snapshot; answerCount: number }) {
  const responses = [...(snapshot.examResponses ?? [])].sort((a, b) => a.index - b.index);
  return <section className="exam-review" aria-label="Chi tiết bài kiểm tra">
    <h3>Đáp án từng câu</h3>
    {responses.length !== answerCount && <p className="practice-hint">Một số chi tiết không còn trên thiết bị. Điểm tổng kết vẫn lấy từ máy chủ.</p>}
    {responses.length === 0 && <p>Chưa có câu trả lời để xem lại.</p>}
    {responses.map(({ index, choice }) => {
      const [front, back] = faces(run.questions[index].item, run.direction);
      const correct = choice === back;
      return <article key={index}>
        <h3>Câu {index + 1} · {front}</h3>
        <p className={correct ? "exam-correct" : "exam-wrong"}>{correct ? "Đúng" : "Sai"} · Câu trả lời: {choice}</p>
        <p>Đáp án đúng: {back}</p>
      </article>;
    })}
  </section>;
}
function Turn({
  run,
  index,
  finishing,
  expired,
  finish,
  next,
  snapshot,
  persist,
}: {
  snapshot: Snapshot;
  persist: Update;
  run: Run;
  index: number;
  finishing: boolean;
  expired: boolean;
  finish: () => void;
  next: () => void;
}) {
  const question = run.questions[index];
  const { item, options } = question;
  const [front, back] = faces(item, run.direction);
  const flipped = snapshot.flipped;
  const [since] = useState(() => performance.now());
  const selection = snapshot.answer;
  const cache = useQueryClient();
  const save = useMutation({
    networkMode: "always",
    mutationFn: (entry: Answer) => {
      if (!navigator.onLine) throw Error("offline");
      return saveAnswer(run, question, entry, persist)();
    },
    onSuccess: (_, entry) => {
      refreshStatistics(cache, run.language);
      persist({ confirmed: true, ...(run.exam && entry.choice !== undefined ? {
        examResponses: [...(snapshot.examResponses ?? []).filter(response => response.index !== index), { index, choice: entry.choice }],
      } : {}) });
    },
  });
  const busy = save.isPending || finishing;
  const done = snapshot.confirmed;
  const total = run.questions.length;
  const last = index === total - 1;
  const canAdvance = done && !busy && !expired && !last;
  const gesture = useRef<(SlideGesture & { eligible: boolean }) | null>(null);
  const suppressFlipUntil = useRef(0);

  function advance() {
    if (canAdvance && !deadlinePassed(snapshot.deadlineAt)) next();
  }
  // A swipe can only move forward from an already acknowledged answer.
  // Never use a gesture to submit the final question or change an FSRS grade.
  const swipe = {
    onTouchStart: (event: TouchEvent<HTMLElement>) => {
      suppressFlipUntil.current = 0;
      const touch = event.touches[0];
      gesture.current = event.touches.length === 1 ? {
        id: touch.identifier, x: touch.clientX, y: touch.clientY,
        time: Date.now(), eligible: canAdvance,
      } : null;
    },
    onTouchMove: (event: TouchEvent<HTMLElement>) => {
      if (event.touches.length !== 1) gesture.current = null;
    },
    onTouchCancel: () => { gesture.current = null; },
    onTouchEnd: (event: TouchEvent<HTMLElement>) => {
      const start = gesture.current;
      gesture.current = null;
      const touch = Array.from(event.changedTouches).find(value => value.identifier === start?.id);
      if (!start || !touch || event.touches.length) return;
      const direction = swipeDirection(start, touch.clientX, touch.clientY, Date.now());
      if (direction === null) return;
      suppressFlipUntil.current = Date.now() + 400;
      if (direction === 1 && start.eligible) advance();
    },
  };
  function answer(at: number, value: Pick<Answer, "choice" | "rating">) {
    if (selection || busy || expired || deadlinePassed(snapshot.deadlineAt)) return;
    const entry = {
      ...value,
      ms: Math.min(3600000, Math.max(0, Math.round(at - since))),
      requestId: snapshot.questions[index].requestId,
    };
    const stored = read(run.language);
    if (
      stored &&
      (stored.id !== run.id || stored.index !== index || stored.answer)
    ) {
      window.alert("Phiên đã thay đổi ở cửa sổ khác. Vui lòng tải lại.");
      return;
    }
    persist({ answer: entry });
    save.mutate(entry);
  }
  return (
    <section className="practice-turn">
      <div className="practice-row">
        <span>
          {run.exam ? "Kiểm tra · " : ""}{run.language.name} · {categories[item.kind].label}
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
          <div className="card practice-face" {...swipe}>
            <span>Chọn đáp án đúng</span>
            <strong>{front}</strong>
          </div>
          <div className="practice-pair">
            {options.map((option, i) => (
              <button
                key={option}
                disabled={!!selection || busy || expired}
                className={
                  !run.exam && done && option === back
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
              {run.exam ? "Đã lưu câu trả lời." : selection?.choice === back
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
            disabled={busy}
            onClick={event => {
              if (event.detail !== 0 && Date.now() < suppressFlipUntil.current) return;
              persist({ flipped: !flipped });
            }}
            {...swipe}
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
      {!run.exam && (options
        ? run.direction === "forward" || done
        : run.direction === "forward"
          ? !flipped
          : flipped) && (
        <SpeakButton
          text={item.title}
          languageCode={run.language.language_code}
        />
      )}
      {busy && <p role="status">Đang lưu…</p>}
      {selection && !done && !busy && (
        <div role="alert">
          {/^(Thẻ đã|Không thể ghi nhận|Phiên đăng|Bạn không có quyền)/.test(
            save.error?.message ?? "",
          )
            ? save.error?.message
            : "Chưa xác nhận được kết quả. Kiểm tra kết nối và thử lại."}{" "}
          <button
            disabled={busy}
            onClick={() =>
              save.mutate(selection)
            }
          >
            Thử lưu lại
          </button>
        </div>
      )}
      {!expired && !(done && last) && (
        <button
          disabled={busy || (!!selection && !done)}
          onClick={() => {
            if (window.confirm("Kết thúc sớm và xem các câu đã lưu?")) finish();
          }}
        >
          Kết thúc sớm
        </button>
      )}
      {done && !expired && (
        <div className="practice-next" role="group" aria-label="Điều hướng câu hỏi">
          {canAdvance && <p className="practice-hint practice-swipe-hint">Vuốt trái trên thẻ hoặc nhấn tiếp.</p>}
          <button
            className="primary"
            disabled={busy}
            onClick={last ? finish : advance}
          >
            {last ? run.exam ? "Nộp bài" : "Xem tổng kết" : "Câu tiếp theo"}
            {!last && <ChevronRight size={20} aria-hidden="true" />}
          </button>
        </div>
      )}
    </section>
  );
}
