import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import type { Language } from "../../types/domain";
import { groupPracticePath, type LibraryPracticeSelection } from "./librarySelection";
import { readGroupProgress } from "./groupProgress";
import { findSavedGroup, readSavedGroups, removeSavedGroup, saveGroupSelection, savedGroupLimit, type SaveGroupResult } from "./savedGroups";

export function SavedGroups({ language }: { language: Language }) {
  const { user_id: userId, id: workspaceId } = language;
  const [data, setData] = useState(() => readSavedGroups(userId, workspaceId));
  const [expanded, setExpanded] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  useEffect(() => {
    const refresh = () => setData(readSavedGroups(userId, workspaceId));
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [userId, workspaceId]);
  const groups = data.groups.map(group => {
    const progress = readGroupProgress(group.selection);
    const completed = new Set(progress.completed);
    const count = group.selection.ids.filter(id => completed.has(id)).length;
    return { ...group, count, complete: count === group.selection.ids.length, progressSaved: progress.saved };
  }).sort((a, b) => Number(a.complete) - Number(b.complete) || b.createdAt - a.createdAt);
  return <section className="card saved-groups" aria-label="Nhóm đang luyện">
    <div className="saved-groups-heading">
      <h2>Nhóm đang luyện</h2>
      {!!groups.length && <small>{groups.length}/{savedGroupLimit}</small>}
    </div>
    {!data.saved && <p role="alert">Không đọc được danh sách nhóm trên thiết bị.</p>}
    {removeFailed && <p role="alert">Chưa bỏ lưu được nhóm. Hãy thử lại.</p>}
    {!groups.length && data.saved && <p className="practice-hint">Chọn nhiều mục trong Thư viện để lưu nhóm và luyện tiếp sau.</p>}
    {groups.slice(0, expanded ? groups.length : 3).map(group => (
      <article className="saved-group-row" key={group.selection.groupId}>
        <div className="saved-group-info">
          <strong>Nhóm {group.selection.ids.length} mục</strong>
          <small>{new Date(group.createdAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</small>
          <small>{group.complete ? "Đã luyện hết" : `Đã luyện ${group.count}/${group.selection.ids.length} mục`}{!group.progressSaved ? " · Tiến độ chưa xác nhận lưu trên thiết bị" : ""}</small>
          <progress aria-label={`Tiến độ nhóm ${group.selection.ids.length} mục`} value={group.count} max={group.selection.ids.length} />
        </div>
        <div className="saved-group-actions">
          <Link className="button" to={groupPracticePath(group.selection)} state={{ librarySelection: group.selection }}>
            {group.complete ? "Xem nhóm" : "Tiếp tục nhóm"} <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <button type="button" onClick={() => {
            if (!window.confirm("Bỏ lưu nhóm này? Từ vựng, lịch sử học và FSRS vẫn được giữ.")) return;
            const result = removeSavedGroup(userId, workspaceId, group.selection.groupId);
            setRemoveFailed(!result.saved);
            if (result.saved) setData(result);
          }}>Bỏ lưu</button>
        </div>
      </article>
    ))}
    {groups.length > 3 && <button type="button" onClick={() => setExpanded(value => !value)}>
      {expanded ? "Thu gọn" : `Xem tất cả ${groups.length} nhóm`}
    </button>}
    {groups.length > 0 && <small className="practice-hint">Danh sách và tiến độ nhóm chỉ lưu trên thiết bị này.</small>}
  </section>;
}

export function SaveCurrentGroup({ selection }: { selection: LibraryPracticeSelection }) {
  const [status, setStatus] = useState<SaveGroupResult | undefined>(() =>
    selection.groupId && findSavedGroup(selection.userId, selection.workspaceId, selection.groupId) ? "saved" : undefined,
  );
  if (status === "saved") return null;
  return <div className="saved-group-save">
    <small className="practice-hint">Nhóm chưa được lưu để mở lại sau.</small>
    {status === "full" && <p role="alert">Đã đủ {savedGroupLimit} nhóm. Bỏ lưu một nhóm cũ để lưu nhóm này.</p>}
    {status === "unavailable" && <p role="alert">Chưa lưu được nhóm trên thiết bị.</p>}
    <button type="button" onClick={() => setStatus(saveGroupSelection(selection))}>Lưu nhóm này</button>
  </div>;
}
