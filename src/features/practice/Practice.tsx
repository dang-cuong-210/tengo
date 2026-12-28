import { useMemo, useState } from "react";
import { refreshStatistics } from "../../hooks/useStatistics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Layers, ListChecks, ArrowRight, Target, ClipboardCheck } from "lucide-react";
import { useWorkspace } from "../../hooks/useWorkspace";
import type { Language, Workspace } from "../../types/domain";
import type { ReviewDirection, PracticeMode } from "../../types/practice";
import { allPages } from "../../services/library";
import { practiceService as service } from "../../services/practice";
import { loadDifficult } from "../../services/difficult";
import { loadSessionRetry } from "../../services/examHistory";
import { knowledgeService } from "../../services/knowledge";
import { tagService } from "../../services/tags";
import { collectionService } from "../../services/collections";
import { categories, workspaceKinds, meaningPreview } from "../library/catalog";
import { levelLabel } from "../library/levels";
import {
  inventory,
  filteredIds,
  quizItems,
} from "../../services/practiceIndex";
import { plan, quizPool, uniqueQuizPrompts, type Question } from "./deck";
import { Round, type Run } from "./Round";
import { read, restore, clear } from "./resume";
import { groupPracticePath, groupIdSchema, readLibrarySelection, type LibraryPracticeSelection } from "./librarySelection";
import { findSavedGroup } from "./savedGroups";
import { SavedGroups, SaveCurrentGroup } from "./SavedGroups";
import { GroupMembersEditor } from "./GroupMembersEditor";
import { readGroupProgress, recordGroupProgress, resetGroupProgress } from "./groupProgress";
import "./practice.css";

export default function Practice() {
  const { data } = useWorkspace();
  if (!data) return null;
  return (
    <PracticePage
      key={data.profile.id + data.settings.active_language_id}
      workspace={data}
    />
  );
}
function PracticePage({ workspace }: { workspace: Workspace }) {
  const languages = workspace.languages.filter((l) => !l.is_archived);
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const [selected, setSelected] = useState(
    params.get("language") ?? workspace.settings.active_language_id,
  );
  const language = languages.find((l) => l.id === selected) ?? languages[0];
  const [run, setRun] = useState<Run>();
  const [retrySource, setRetrySource] = useState<string>();
  const retryActive = !!(retrySource || (params.get("language") === language?.id && params.get("retrySession")));
  const selectionRequested = !retrySource && params.has("selection");
  const stateSelection = language ? readLibrarySelection(location.state, language.user_id, language.id) : null;
  const groupParam = params.get("group");
  const savedGroup = language && groupParam && groupIdSchema.safeParse(groupParam).success
    ? findSavedGroup(language.user_id, language.id, groupParam)
    : undefined;
  const savedSelection = savedGroup?.selection;
  const rawSelection = selectionRequested
    ? params.get("selection") === "1" && language && params.get("language") === language.id
      ? groupParam
        ? savedSelection ?? (stateSelection?.groupId === groupParam ? stateSelection : null)
        : stateSelection
      : null
    : undefined;
  // Old history entries remain usable and get a stable, per-entry group key.
  const librarySelection = rawSelection
    ? { ...rawSelection, groupId: rawSelection.groupId ?? `legacy-${location.key}` }
    : rawSelection;
  const returnGroup = run?.groupId
    ? librarySelection && librarySelection.groupId === run.groupId && librarySelection.userId === run.language.user_id && librarySelection.workspaceId === run.language.id
      ? librarySelection
      : findSavedGroup(run.language.user_id, run.language.id, run.groupId)?.selection
    : undefined;
  function clearLibrarySelection() {
    if (language) setParams({ language: language.id, mode: "manual" }, { replace: true });
  }
  return (
    <div className="practice">
      <header>
        <p className="eyebrow">TENGO · PRACTICE</p>
        <h1>Luyện tập</h1>
      </header>
      {!language ? (
        <Link to="/settings/languages">Thêm ngôn ngữ để luyện tập</Link>
      ) : run ? (
        <Round
          run={run}
          onDoneLabel={returnGroup ? "Tiếp tục nhóm" : undefined}
          onDone={() => {
            if (returnGroup && returnGroup.groupId !== librarySelection?.groupId) {
              navigate(groupPracticePath(returnGroup), { state: { librarySelection: returnGroup } });
            }
            setRun(undefined);
          }}
          onRetry={() => {
            // Start a fresh setup scoped to the completed server session.
            setRetrySource(run.id);
            setParams({
              language: run.language.id,
              retrySession: run.id,
              mode: "manual",
            }, { replace: true });
            setRun(undefined);
            window.scrollTo(0, 0);
          }}
        />
      ) : (
        <>
          <label>
            Ngôn ngữ luyện tập
            <select
              value={language.id}
              disabled={selectionRequested}
              onChange={(e) => {
                setRetrySource(undefined);
                setSelected(e.target.value);
              }}
            >
              {languages.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name} · {l.native_name}
                  {read(l) ? " · Đang dở" : ""}
                </option>
              ))}
            </select>
          </label>
          {!retryActive && !selectionRequested && <>
          <SavedGroups key={language.id} language={language} />
          <Link className="card speaking-entry" to={`/practice/difficult?language=${encodeURIComponent(language.id)}`}>
            <div><strong>Sổ từ khó</strong><p>Ôn lại những mục đã trả lời sai trong 30 ngày gần nhất.</p></div>
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
          <Link className="card speaking-entry" to={`/practice/history?language=${encodeURIComponent(language.id)}`}>
            <div><strong>Lịch sử kiểm tra</strong><p>Xem lại điểm số, câu sai và tiến bộ qua từng phiên.</p></div>
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
          <Link className="card speaking-entry" to={`/practice/speaking?language=${encodeURIComponent(language.id)}`}>
            <div><strong>Luyện đọc & nói</strong><p>Nghe mẫu, đọc thành tiếng và nghe lại giọng của mình.</p></div>
            <ArrowRight size={20} aria-hidden="true" />
          </Link>
          </>}
          {librarySelection === null ? (
            <section className="card retry-session" aria-label="Luyện nhóm đã chọn">
              <h2>Không tìm thấy nhóm đã chọn</h2>
              <p role="alert">Lựa chọn không còn khả dụng hoặc không thuộc ngôn ngữ hiện tại. Hãy chọn lại trong Thư viện.</p>
              <Link to="/library" className="button primary">Về Thư viện</Link>
              <button type="button" onClick={clearLibrarySelection}>Bỏ chọn nhóm</button>
            </section>
          ) : <Setup
            key={language.id + ":" + (librarySelection?.groupId ?? "default") + ":" + (savedGroup?.progressRevision ?? "")}
            language={language}
            goal={
              workspace.goals.find((g) => g.language_id === language.id)
                ?.daily_review_goal
            }
            retrySource={retrySource}
            clearRetrySource={() => setRetrySource(undefined)}
            librarySelection={librarySelection}
            clearLibrarySelection={clearLibrarySelection}
            begin={next => {
              setRetrySource(undefined);
              setRun(next);
            }}
          />}
        </>
      )}
    </div>
  );
}
async function load(id: string) {
  const [queue, { cards, items }, tags, topics] = await Promise.all([
    service.queue(id, 500),
    inventory(id),
    allPages((offset) => tagService.list(id, { limit: 100, offset })),
    allPages((offset) => collectionService.list(id, { limit: 100, offset })),
  ]);
  return {
    queue,
    cards,
    items,
    levels: tags.filter((t) => levelLabel(t.name)),
    topics,
  };
}
function Setup({
  language,
  goal,
  begin,
  retrySource,
  clearRetrySource,
  librarySelection,
  clearLibrarySelection,
}: {
  language: Language;
  goal?: number;
  begin: (run: Run) => void;
  retrySource?: string;
  clearRetrySource: () => void;
  librarySelection?: LibraryPracticeSelection;
  clearLibrarySelection: () => void;
}) {
  const [saved, setSaved] = useState(() => read(language));
  const resume = useMutation({
    mutationFn: () => restore(language, saved!),
    networkMode: "always",
    onSuccess: begin,
  });
  const cache = useQueryClient();
  const close = useMutation({
    mutationFn: async () => {
      await service.start(language.id, saved!.id, saved!.mode);
      await service.finish(language.id, saved!.id);
      if (saved!.groupId && saved!.mode === "manual") {
        const acknowledged = saved!.questions.slice(0, saved!.index + Number(saved!.confirmed));
        if (acknowledged.length) recordGroupProgress({
          userId: language.user_id, workspaceId: language.id, groupId: saved!.groupId,
        }, acknowledged.map(question => question.id));
      }
      clear(language, saved!.id);
    },
    onSuccess: () => {
      refreshStatistics(cache, language);
      void cache.invalidateQueries({
        queryKey: ["practice", language.user_id, language.id],
      });
      setSaved(undefined);
    },
  });
  if (saved)
    return (
      <section className="card practice-resume">
        <h2>Phiên đang dở · {language.name}</h2>
        {librarySelection && <p>Nhóm {librarySelection.ids.length} mục đã chọn sẽ chờ đến khi kết thúc phiên hiện tại.</p>}
        <p>
          {saved.exam ? "Kiểm tra" : saved.mode === "fsrs" ? "Flashcard" : "Trắc nghiệm"} · Câu{" "}
          {saved.index + 1} / {saved.questions.length}
        </p>
        {saved.answer && !saved.confirmed && (
          <p role="status">
            Có câu trả lời chờ đồng bộ. Tiếp tục để kiểm tra và gửi lại.
          </p>
        )}
        {resume.isError && (
          <p role="alert">
            {resume.error.message === "changed"
              ? "Kiến thức đã thay đổi hoặc bị xóa. Hãy kết thúc phiên cũ."
              : "Chưa thể tải lại phiên. Kiểm tra kết nối."}
          </p>
        )}
        {close.isError && (
          <p role="alert">Chưa kết thúc được phiên. Hãy thử lại khi có mạng.</p>
        )}
        <button
          className="primary"
          disabled={resume.isPending || close.isPending}
          onClick={() => resume.mutate()}
        >
          Tiếp tục phiên
        </button>
        <button
          disabled={resume.isPending || close.isPending}
          onClick={() => {
            if (
              window.confirm("Kết thúc phiên? Câu chưa đồng bộ có thể bị mất.")
            )
              close.mutate();
          }}
        >
          Kết thúc phiên cũ
        </button>
      </section>
    );
  return <Dashboard language={language} goal={goal} begin={begin} retrySource={retrySource} clearRetrySource={clearRetrySource} librarySelection={librarySelection} clearLibrarySelection={clearLibrarySelection} />;
}
function Dashboard({
  language,
  goal,
  begin,
  retrySource,
  clearRetrySource,
  librarySelection,
  clearLibrarySelection,
}: {
  language: Language;
  goal?: number;
  begin: (run: Run) => void;
  retrySource?: string;
  clearRetrySource: () => void;
  librarySelection?: LibraryPracticeSelection;
  clearLibrarySelection: () => void;
}) {
  const id = language.id;
  const navigate = useNavigate();
  const [editingMembers, setEditingMembers] = useState(false);
  const [params, setParams] = useSearchParams();
  // The explicit intent also covers the render before router search params update.
  const [retrySession, setRetrySession] = useState(librarySelection ? "" : retrySource ?? (params.get("language") === id ? params.get("retrySession") ?? "" : ""));
  const [favorite, setFavorite] = useState(!retrySource && !librarySelection && params.get("favorite") === "1");
  const [activity, setActivity] = useState<PracticeMode | "exam">(librarySelection || retrySession || params.get("mode") === "manual" ? "manual" : "fsrs");
  const selectionIds = useMemo(() => new Set(librarySelection?.ids ?? []), [librarySelection]);
  const groupScope = librarySelection?.groupId ? {
    userId: language.user_id, workspaceId: id, groupId: librarySelection.groupId,
  } : undefined;
  const savedGroup = groupScope ? findSavedGroup(groupScope.userId, groupScope.workspaceId, groupScope.groupId) : undefined;
  const [groupProgress, setGroupProgress] = useState(() => groupScope
    ? readGroupProgress(groupScope) : { completed: [] as string[], saved: true });
  const completedIds = new Set(groupProgress.completed.filter(itemId => selectionIds.has(itemId)));
  const exam = activity === "exam";
  const mode: PracticeMode = activity === "fsrs" && !librarySelection ? "fsrs" : "manual";
  const [difficultMinimum, setDifficultMinimum] = useState(retrySource || librarySelection ? "0" : params.get("difficult") === "2" ? "2" : params.get("difficult") === "1" ? "1" : "0");
  const [direction, setDirection] = useState<ReviewDirection>("forward");
  const [kind, setKind] = useState("");
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("");
  const [size, setSize] = useState(librarySelection ? String(Math.min(librarySelection.ids.length, 50)) : retrySession ? "50" : "10");
  const [examMinutes, setExamMinutes] = useState("0");
  const key = ["practice", language.user_id, id];
  const data = useQuery({
    queryKey: key,
    queryFn: () => load(id),
    staleTime: 0,
    refetchOnWindowFocus: true,
    retry: 1,
  });
  const filtering = !!(topic || level);
  const filtered = useQuery({
    queryKey: [...key, topic, level],
    enabled: filtering,
    staleTime: 0,
    queryFn: () => filteredIds(id, topic, level),
  });
  const difficult = useQuery({
    queryKey: [...key, "difficult"],
    enabled: difficultMinimum !== "0",
    queryFn: () => loadDifficult(id, language.user_id),
    retry: 1,
  });
  const difficultIds = useMemo(() => new Set((difficult.data ?? []).filter(entry => entry.misses >= Number(difficultMinimum)).map(entry => entry.id)), [difficult.data, difficultMinimum]);
  const retry = useQuery({
    queryKey: [...key, "retry-session", retrySession],
    enabled: !!retrySession,
    queryFn: () => loadSessionRetry(id, language.user_id, retrySession),
    retry: 1,
  });
  const quiz = useQuery({
    queryKey: [...key, "quiz"],
    enabled: mode === "manual",
    queryFn: () => quizItems(id),
  });
  const pool = useMemo(
    () =>
      quizPool(
        (quiz.data ?? []).filter((item) => meaningPreview(item).trim()),
        direction,
      ),
    [quiz.data, direction],
  );
  const prepare = useMutation({
    mutationFn: async (ready: ReturnType<typeof plan>["ready"]) => {
      const rows = await knowledgeService.getMany(
        id,
        ready.map((q) => q.item.id),
      );
      const lookup = new Map(rows.map((i) => [i.id, i]));
      return ready.map((q) => {
        const item = lookup.get(q.item.id);
        if (!item || item.updated_at !== q.item.updated_at)
          throw new Error("changed");
        return { ...q, item };
      });
    },
  });
  const prepareSelection = useMutation({
    mutationFn: async (questions: Question[]) => {
      if (groupScope) {
        const latestGroup = findSavedGroup(groupScope.userId, groupScope.workspaceId, groupScope.groupId);
        if (savedGroup && (!latestGroup || latestGroup.progressRevision !== savedGroup.progressRevision ||
          latestGroup.selection.ids.length !== selectionIds.size || latestGroup.selection.ids.some(itemId => !selectionIds.has(itemId)))) {
          throw new Error("Group membership changed");
        }
        const latestProgress = readGroupProgress(groupScope);
        if (questions.some(question => latestProgress.completed.includes(question.item.id))) {
          throw new Error("Group progress changed");
        }
      }
      const rows = await knowledgeService.getMany(id, questions.map(question => question.item.id));
      const latest = new Map(rows.map(item => [item.id, item]));
      return questions.map(question => {
        const item = latest.get(question.item.id);
        if (!item || item.memorized_at !== null || item.deleted_at !== null ||
          item.user_id !== language.user_id || item.language_id !== id ||
          item.updated_at !== question.item.updated_at || !selectionIds.has(item.id)) {
          throw new Error("Selection changed");
        }
        return { ...question, item };
      });
    },
  });
  const sync = useMutation({
    mutationFn: async (rows: { id: string; revision: string }[]) => {
      for (const row of rows)
        await service.refreshCard(id, row.id, row.revision);
    },
    onSettled: async () => {
      await data.refetch();
    },
  });
  if (
    (mode === "manual" && quiz.isError) ||
    data.isError ||
    (filtered.isError && filtering)
  )
    return (
      <div role="alert" className="card">
        Không thể tải dữ liệu luyện tập.{" "}
        <button
          onClick={() => {
            void data.refetch();
            if (filtering) void filtered.refetch();
            if (mode === "manual") void quiz.refetch();
          }}
        >
          Thử lại
        </button>
      </div>
    );
  if (!data.data) return <p role="status">Đang tải lịch ôn…</p>;
  const { items, cards, queue, topics, levels } = data.data;
  if (editingMembers && savedGroup && quiz.data) return <GroupMembersEditor key={savedGroup.selection.groupId}
    group={savedGroup} language={language} items={quiz.data} onCancel={() => setEditingMembers(false)}
    onSaved={updated => {
      setEditingMembers(false);
      navigate(groupPracticePath(updated.selection), { replace: true, state: { librarySelection: updated.selection } });
    }} />;
  const counts = {
    vocabulary: 0,
    grammar: 0,
    kanji: 0,
    hanzi: 0,
    phrase: 0,
    note: 0,
  };
  for (const item of items) counts[item.kind]++;
  const selectedActive = librarySelection ? items.filter(item => selectionIds.has(item.id)).length : 0;
  const matches = items.filter(
    (item) =>
      (!librarySelection || (selectionIds.has(item.id) && !completedIds.has(item.id))) &&
      (!kind || kind === item.kind) &&
      (!favorite || !!item.favorite_at) &&
      (!retrySession || retry.data?.ids.has(item.id)) &&
      (difficultMinimum === "0" || difficultIds.has(item.id)) &&
      (!filtering || filtered.data?.has(item.id)),
  );
  const dashboard = plan(items, cards, queue, direction);
  const deck =
    !kind && !filtering && !favorite && !retrySession && !librarySelection && difficultMinimum === "0" ? dashboard : plan(matches, cards, queue, direction);
  const flash = mode === "fsrs";
  const ids = new Set(matches.map((i) => i.id));
  const candidates = flash
    ? []
    : (quiz.data ?? []).filter((i) => ids.has(i.id) && pool.available(i));
  // An exam should not ask the same normalized prompt twice.
  const examCandidates = exam ? uniqueQuizPrompts(candidates, direction) : candidates;
  const count = Number(size);
  const available = flash ? deck.ready.length : examCandidates.length;
  const total = Math.min(count, available);
  const loading =
    prepare.isPending ||
    prepareSelection.isPending ||
    (!flash && quiz.isFetching) ||
    (filtering && filtered.isFetching) ||
    (!!retrySession && (retry.isPending || retry.isFetching || retry.isError)) ||
    (difficultMinimum !== "0" && (difficult.isPending || difficult.isFetching || difficult.isError)) ||
    data.isFetching ||
    sync.isPending;
  const reviewed =
    goal === undefined ? 0 : Math.max(0, goal - queue.review_remaining);
  return (
    <>
      {!retrySession && !librarySelection && <>
      <section className="card practice-stats" aria-label="Hôm nay">
        <div>
          Đến hạn<strong>{dashboard.due}</strong>
        </div>
        <div>
          Kiến thức mới<strong>{dashboard.fresh}</strong>
        </div>
        <div>
          <span>
            <Target size={16} /> Mục tiêu ôn hôm nay
          </span>
          <strong>{goal === undefined ? "—" : reviewed + " / " + goal}</strong>
          <progress aria-label="Mục tiêu ôn" value={reviewed} max={goal || 1} />
        </div>
      </section>
      <p className="practice-hint">
        Theo chiều thẻ đã chọn · Còn {queue.new_remaining} lượt học mới và{" "}
        {queue.review_remaining} lượt ôn theo mục tiêu hôm nay.
      </p>
      {dashboard.refresh.length > 0 && (
        <div className="card">
          <p>
            {dashboard.refresh.length} thẻ có nội dung đã sửa. Cập nhật để tiếp
            tục theo lịch cũ.
          </p>
          <button
            disabled={loading}
            onClick={() => sync.mutate(dashboard.refresh)}
          >
            Cập nhật thẻ
          </button>
          {sync.isError && (
            <p role="alert">Chưa cập nhật hết thẻ. Vui lòng thử lại.</p>
          )}
        </div>
      )}
      </>}
      {librarySelection && <section className="card retry-session" aria-label="Luyện nhóm đã chọn">
        <h2>Luyện nhóm đã chọn</h2>
        {librarySelection.groupId && <SaveCurrentGroup key={librarySelection.groupId} selection={librarySelection} />}
        {savedGroup && <button type="button" disabled={loading || !quiz.data} onClick={() => setEditingMembers(true)}>Sửa danh sách nhóm</button>}
        <p><strong>{librarySelection.ids.length} mục đã chọn</strong> · {selectedActive} mục còn đang học.</p>
        {selectedActive < librarySelection.ids.length && <p role="status">Bỏ qua {librarySelection.ids.length - selectedActive} mục đã nhớ hoặc không còn khả dụng.</p>}
        <p className="practice-hint">Câu hỏi chỉ lấy từ nhóm này. Đáp án nhiễu có thể lấy từ kiến thức khác cùng ngôn ngữ. Không thay đổi FSRS.</p>
        <div className="group-progress">
          <strong>Đã luyện {completedIds.size}/{librarySelection.ids.length} mục</strong>
          <progress aria-label="Tiến độ nhóm đã chọn" value={completedIds.size} max={librarySelection.ids.length} />
          {!loading && <small>{available} câu còn có thể luyện trong nhóm.</small>}
        </div>
        {librarySelection.ids.length > 50 && <p className="practice-hint">Tối đa 50 câu mỗi phiên. Phiên tiếp theo không lặp lại mục đã trả lời và lưu thành công.</p>}
        {completedIds.size > 0 && !items.some(item => selectionIds.has(item.id) && !completedIds.has(item.id)) && <p role="status">Hoàn thành các mục đang học trong nhóm.</p>}
        {!groupProgress.saved && <p role="alert">Không lưu hoặc đọc được tiến độ nhóm trên thiết bị. Tiến độ có thể bị mất khi tải lại.</p>}
        {groupScope && completedIds.size > 0 && <button type="button" onClick={() => {
          if (window.confirm("Luyện lại toàn bộ nhóm? Lịch sử học và FSRS không thay đổi.")) {
            setGroupProgress(resetGroupProgress(groupScope));
            prepareSelection.reset();
            setSize(String(Math.min(librarySelection.ids.length, 50)));
          }
        }}>Luyện lại cả nhóm</button>}
        <button type="button" onClick={() => { setSize("10"); setActivity("manual"); clearLibrarySelection(); }}>Bỏ chọn nhóm</button>
      </section>}
      {retrySession && <section className="card retry-session" aria-label="Ôn lại câu sai">
        <h2>Ôn lại câu sai</h2>
        <p className="practice-hint">Chỉ luyện các mục sai của phiên đã chọn. Không gồm mục đã nhớ hoặc đã xóa; lịch FSRS không thay đổi.</p>
        {retry.isPending || retry.isFetching ? <p role="status">Đang tải câu sai…</p> : retry.isError ? <><p role="alert">Không thể tải câu sai từ phiên này.</p><button type="button" onClick={() => void retry.refetch()}>Thử tải lại</button></> : <p>{retry.data?.ids.size ?? 0} mục có thể đưa vào ôn{retry.data && retry.data.wrong > retry.data.ids.size ? `; bỏ qua ${retry.data.wrong - retry.data.ids.size} mục không còn phù hợp` : ""}.</p>}
        <button type="button" onClick={() => { setRetrySession(""); clearRetrySource(); setSize("10"); const next = new URLSearchParams(params); next.delete("retrySession"); setParams(next, { replace: true }); }}>Bỏ lọc phiên cũ</button>
      </section>}
      {!items.length ? (
        <div className="card">
          <h2>Chưa có kiến thức để luyện tập</h2>
          <Link to="/library">Mở thư viện</Link>
        </div>
      ) : (
        <form
          className="card practice-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (loading || !total || (librarySelection && prepareSelection.isError)) return;
            let questions: Question[] | null = flash
              ? await prepare
                  .mutateAsync(deck.ready.slice(0, total))
                  .catch(() => null)
              : pool.build(examCandidates, total);
            if (librarySelection && questions?.length) {
              questions = await prepareSelection.mutateAsync(questions).catch(() => null);
            }
            if (questions?.length)
              begin({
                id: crypto.randomUUID(),
                language,
                mode,
                groupId: librarySelection?.groupId,
                exam,
                examMinutes: exam && examMinutes !== "0" ? Number(examMinutes) : undefined,
                direction,
                questions,
              });
          }}
        >
          <h2>{exam ? "Tạo đề kiểm tra" : "Phiên luyện tập"}</h2>
          {prepare.isError && (
            <p role="alert">
              Không thể tải thẻ. Kiểm tra kết nối và{" "}
              <button
                type="button"
                onClick={() => {
                  prepare.reset();
                  void data.refetch();
                }}
              >
                Tải lại
              </button>
            </p>
          )}
          {librarySelection && prepareSelection.isError && (
            <p role="alert">
              Nhóm đã thay đổi hoặc chưa tải được. Hãy cập nhật danh sách trước khi bắt đầu.{" "}
              <button type="button" onClick={() => {
                prepareSelection.reset();
                if (groupScope) {
                  const current = findSavedGroup(groupScope.userId, groupScope.workspaceId, groupScope.groupId);
                  if (current) navigate(groupPracticePath(current.selection), { replace: true, state: { librarySelection: current.selection } });
                  setGroupProgress(readGroupProgress(groupScope));
                }
                void data.refetch();
                void quiz.refetch();
              }}>Tải lại nhóm</button>
            </p>
          )}
          <div className="practice-pair practice-mode-options">
            <button
              type="button"
              aria-pressed={flash}
              disabled={!!retrySession || !!librarySelection}
              onClick={() => setActivity("fsrs")}
            >
              <Layers size={20} />
              Flashcard
            </button>
            <button
              type="button"
              aria-pressed={activity === "manual"}
              onClick={() => setActivity("manual")}
            >
              <ListChecks size={20} />
              Trắc nghiệm
            </button>
            <button type="button" aria-pressed={exam} disabled={!!retrySession} onClick={() => setActivity("exam")}>
              <ClipboardCheck size={20} />
              Kiểm tra
            </button>
          </div>
          <p className="practice-hint">
            {flash
              ? "Ôn thẻ đến hạn trước, sau đó học thẻ mới. Đánh giá để cập nhật lịch FSRS."
              : exam
                ? "Tạo đề trắc nghiệm theo bộ lọc bên dưới. Đáp án đúng chỉ hiện khi nộp bài; kết quả lưu từng câu, không thay đổi lịch FSRS."
                : "Chọn 1 trong 4 đáp án từ cùng ngôn ngữ. Lưu kết quả riêng, giữ nguyên lịch FSRS."}
          </p>
          {!librarySelection && <>
          <label className="practice-favorite-filter">
            <input type="checkbox" checked={favorite} onChange={(e) => setFavorite(e.target.checked)} />
            Chỉ mục yêu thích
          </label>
          <label>Sổ từ khó
            <select aria-label="Sổ từ khó" value={difficultMinimum} onChange={event => setDifficultMinimum(event.target.value)}>
              <option value="0">Tất cả mục</option>
              <option value="1">Sai từ 1 lần trong 30 ngày</option>
              <option value="2">Sai từ 2 lần trong 30 ngày</option>
            </select>
          </label>
          {difficultMinimum !== "0" && difficult.isError && <div role="alert">Không thể tải sổ từ khó. <button type="button" onClick={() => void difficult.refetch()}>Thử lại</button></div>}
          {favorite && <p className="practice-hint">Mục đã nhớ vẫn được lưu trong Yêu thích nhưng cần Học lại để đưa trở về lịch ôn.</p>}
          </>}
          <div className="practice-fields">
            {!librarySelection && <>
            <label>
              Danh mục
              <select value={kind} onChange={(e) => setKind(e.target.value)}>
                <option value="">Tất cả</option>
                {workspaceKinds(language.language_code, counts).map((k) => (
                  <option key={k} value={k}>
                    {categories[k].label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Chủ đề
              <select value={topic} onChange={(e) => setTopic(e.target.value)}>
                <option value="">Tất cả</option>
                {topics.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Cấp độ
              <select value={level} onChange={(e) => setLevel(e.target.value)}>
                <option value="">Tất cả</option>
                {levels.map((t) => (
                  <option key={t.id} value={t.id}>
                    {levelLabel(t.name)}
                  </option>
                ))}
              </select>
            </label>
            </>}
            <label>
              Chiều thẻ
              <select
                value={direction}
                onChange={(e) =>
                  setDirection(
                    e.target.value === "reverse" ? "reverse" : "forward",
                  )
                }
              >
                <option value="forward">Từ → Nghĩa</option>
                <option value="reverse">Nghĩa → Từ</option>
              </select>
            </label>
            <label>
              Số câu
              <input
                type="number"
                inputMode="numeric"
                required
                min={1}
                max={50}
                value={size}
                onChange={(e) => setSize(e.target.value)}
              />
            </label>
            {exam && <label>Giới hạn thời gian
              <select value={examMinutes} onChange={event => setExamMinutes(event.target.value)}>
                <option value="0">Không giới hạn</option>
                {[5, 10, 15, 30, 60].map(minutes => <option key={minutes} value={minutes}>{minutes} phút</option>)}
              </select>
            </label>}
          </div>
          {exam && examMinutes !== "0" && <p className="practice-hint">Đồng hồ bắt đầu khi mở đề; thời gian vẫn chạy khi đóng app hoặc tải lại.</p>}
          <p role="status">
            {retrySession && retry.isError
              ? "Không thể ôn lại câu sai cho đến khi tải thành công."
              : difficultMinimum !== "0" && difficult.isError
              ? "Không thể luyện sổ từ khó cho đến khi tải thành công."
              : loading
              ? "Đang cập nhật…"
              : !matches.length
                ? librarySelection ? "Không còn mục chưa luyện phù hợp trong nhóm." : "Không có kiến thức khớp bộ lọc."
                : !available
                  ? flash
                    ? "Chưa có thẻ phù hợp trong lịch hôm nay. Bạn có thể luyện trắc nghiệm."
                    : librarySelection
                      ? "Nhóm chưa có câu phù hợp. Cần nội dung câu hỏi và ít nhất 4 đáp án khác nhau trong ngôn ngữ."
                      : "Cần ít nhất 4 đáp án khác nhau trong ngôn ngữ này để tạo câu trắc nghiệm."
                  : available + " câu có thể luyện · Tối đa 50 câu mỗi phiên"}
          </p>
          {(exam || librarySelection) && !loading && available > 0 && count > available && <p className="practice-hint">Chỉ có {available} câu phù hợp. {exam ? "Đề" : "Phiên"} sẽ gồm {available} câu.</p>}
          <button
            className="primary"
            disabled={
              loading ||
              (!!librarySelection && prepareSelection.isError) ||
              !available ||
              count < 1 ||
              count > 50 ||
              !Number.isInteger(count)
            }
          >
            {exam ? "Bắt đầu kiểm tra" : "Bắt đầu"}
            {total > 0 && count <= 50 && Number.isInteger(count)
              ? " · " + total + " câu"
              : ""}
            <ArrowRight size={18} />
          </button>
        </form>
      )}
    </>
  );
}
