import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Pencil, Pin } from "lucide-react";
import type { Language } from "../../types/domain";
import { groupPracticePath, type LibraryPracticeSelection } from "./librarySelection";
import { readGroupProgress } from "./groupProgress";
import { GroupBackupPanel } from "./GroupBackupPanel";
import {
  findSavedGroup, readSavedGroups, removeSavedGroup, saveGroupSelection, savedGroupLimit,
  groupNameLimit, groupCategoryLimit, savedGroupName, groupSearchKey, updateSavedGroupMetadata,
  comparePinnedGroups, setSavedGroupPinned,
  type SaveGroupResult, type SavedGroup,
} from "./savedGroups";

function GroupEditor({ group, onSaved, onCancel }: {
  group: SavedGroup;
  onSaved: (groups: SavedGroup[]) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(group.name ?? "");
  const [category, setCategory] = useState(group.category ?? "");
  const [failed, setFailed] = useState(false);
  return <form className="saved-group-editor" onSubmit={event => {
    event.preventDefault();
    const { userId, workspaceId, groupId } = group.selection;
    const result = updateSavedGroupMetadata(userId, workspaceId, groupId, { name, category });
    if (result.saved) onSaved(result.groups);
    else setFailed(true);
  }}>
    <label>Tên nhóm
      <input aria-label="Tên nhóm" value={name} maxLength={groupNameLimit}
        placeholder={`Nhóm ${group.selection.ids.length} mục`} onChange={event => setName(event.target.value)} />
    </label>
    <label>Nhãn phân loại
      <input aria-label="Nhãn phân loại" value={category} maxLength={groupCategoryLimit}
        placeholder="Ví dụ: JLPT N1" onChange={event => setCategory(event.target.value)} />
    </label>
    {failed && <p role="alert">Không lưu được tên hoặc nhãn. Nhóm và tiến độ cũ vẫn được giữ.</p>}
    <div className="saved-group-editor-actions">
      <button type="submit" className="primary">Lưu tên và nhãn</button>
      <button type="button" onClick={onCancel}>Hủy</button>
    </div>
  </form>;
}

export function SavedGroups({ language }: { language: Language }) {
  const { user_id: userId, id: workspaceId } = language;
  const [data, setData] = useState(() => readSavedGroups(userId, workspaceId));
  const [expanded, setExpanded] = useState(false);
  const [removeFailed, setRemoveFailed] = useState(false);
  const [pinFailed, setPinFailed] = useState(false);
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [editing, setEditing] = useState<string>();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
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
  }).sort((a, b) => comparePinnedGroups(a, b) || Number(a.complete) - Number(b.complete) || b.createdAt - a.createdAt);
  const categories = [...new Map(groups.filter(group => group.category)
    .map(group => ["label:" + groupSearchKey(group.category!), group.category!] as const)).entries()]
    .sort((a, b) => a[1].localeCompare(b[1], "vi"));
  const activeCategory = category === "all" || category === "none" || categories.some(([key]) => key === category) ? category : "all";
  const query = groupSearchKey(search);
  const matches = groups.filter(group =>
    (!pinnedOnly || group.pinnedAt !== undefined) &&
    (!query || groupSearchKey(savedGroupName(group) + " " + (group.category ?? "")).includes(query)) &&
    (status === "all" || (status === "complete" ? group.complete : !group.complete)) &&
    (activeCategory === "all" || (activeCategory === "none" ? !group.category : "label:" + groupSearchKey(group.category ?? "") === activeCategory)),
  );
  const filtering = !!query || status !== "all" || activeCategory !== "all" || pinnedOnly;
  function clearFilters() {
    setSearch(""); setStatus("all"); setCategory("all"); setPinnedOnly(false); setExpanded(false);
  }
  return <section className="card saved-groups" aria-label="Nhóm đang luyện">
    <div className="saved-groups-heading">
      <h2>Nhóm đang luyện</h2>
      {!!groups.length && <small>{groups.length}/{savedGroupLimit}</small>}
    </div>
    {!data.saved && <p role="alert">Không đọc được danh sách nhóm trên thiết bị.</p>}
    {removeFailed && <p role="alert">Chưa bỏ lưu được nhóm. Hãy thử lại.</p>}
    {pinFailed && <p role="alert">Chưa lưu được thay đổi ghim nhóm. Hãy thử lại.</p>}
    {!groups.length && data.saved && <p className="practice-hint">Chọn nhiều mục trong Thư viện để lưu nhóm và luyện tiếp sau.</p>}
    {!!groups.length && <div className="saved-group-filters">
      <label className="saved-group-search">Tìm nhóm
        <input type="search" aria-label="Tìm nhóm" placeholder="Tên hoặc nhãn nhóm" value={search}
          maxLength={120} onChange={event => { setSearch(event.target.value); setExpanded(false); }} />
      </label>
      <label>Tiến độ
        <select aria-label="Trạng thái nhóm" value={status} onChange={event => { setStatus(event.target.value); setExpanded(false); }}>
          <option value="all">Tất cả tiến độ</option>
          <option value="pending">Chưa luyện hết</option>
          <option value="complete">Đã luyện đủ</option>
        </select>
      </label>
      <label>Nhãn
        <select aria-label="Nhãn nhóm" value={activeCategory} onChange={event => { setCategory(event.target.value); setExpanded(false); }}>
          <option value="all">Tất cả nhãn</option>
          <option value="none">Chưa gắn nhãn</option>
          {categories.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <button type="button" className="saved-group-pin-filter" aria-pressed={pinnedOnly} onClick={() => { setPinnedOnly(value => !value); setExpanded(false); }}>
        <Pin size={16} aria-hidden="true" fill={pinnedOnly ? "currentColor" : "none"} /> Chỉ nhóm đã ghim
      </button>
      {filtering && <button type="button" onClick={clearFilters}>Bỏ bộ lọc</button>}
    </div>}
    {groups.length > 0 && matches.length === 0 && <p role="status">Không có nhóm khớp bộ lọc.</p>}
    {matches.slice(0, expanded ? matches.length : 3).map(group => (
      <article className="saved-group-row" key={group.selection.groupId}>
        <div className="saved-group-info">
          <div className="saved-group-title">
            <strong>{savedGroupName(group)}</strong>
            <button type="button" className="saved-group-pin" aria-label={group.pinnedAt !== undefined ? "Bỏ ghim nhóm" : "Ghim nhóm"}
              aria-pressed={group.pinnedAt !== undefined} title={group.pinnedAt !== undefined ? "Bỏ ghim nhóm" : "Ghim nhóm"}
              onClick={() => {
                const result = setSavedGroupPinned(userId, workspaceId, group.selection.groupId, group.pinnedAt === undefined);
                setPinFailed(!result.saved);
                if (result.saved) setData(result);
              }}><Pin size={18} aria-hidden="true" fill={group.pinnedAt !== undefined ? "currentColor" : "none"} /></button>
          </div>
          {group.name && <small>{group.selection.ids.length} mục</small>}
          {group.category && <span className="saved-group-category">{group.category}</span>}
          <small>{new Date(group.createdAt).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" })}</small>
          <small>{group.complete ? "Đã luyện hết" : `Đã luyện ${group.count}/${group.selection.ids.length} mục`}{!group.progressSaved ? " · Tiến độ chưa xác nhận lưu trên thiết bị" : ""}</small>
          <progress aria-label={group.name ? `Tiến độ nhóm ${group.name}` : `Tiến độ nhóm ${group.selection.ids.length} mục`} value={group.count} max={group.selection.ids.length} />
        </div>
        <div className="saved-group-actions">
          <Link className="button" to={groupPracticePath(group.selection)} state={{ librarySelection: group.selection }}>
            {group.complete ? "Xem nhóm" : "Tiếp tục nhóm"} <ArrowRight size={16} aria-hidden="true" />
          </Link>
          <button type="button" onClick={() => setEditing(group.selection.groupId)}>Đổi tên nhóm</button>
          <button type="button" onClick={() => {
            if (!window.confirm("Bỏ lưu nhóm này? Từ vựng, lịch sử học và FSRS vẫn được giữ.")) return;
            const result = removeSavedGroup(userId, workspaceId, group.selection.groupId);
            setRemoveFailed(!result.saved);
            if (result.saved) {
              setData(result);
              if (editing === group.selection.groupId) setEditing(undefined);
            }
          }}>Bỏ lưu</button>
        </div>
        {editing === group.selection.groupId && <GroupEditor key={group.selection.groupId} group={group}
          onSaved={updated => { setData({ groups: updated, saved: true }); setEditing(undefined); }}
          onCancel={() => setEditing(undefined)} />}
      </article>
    ))}
    {matches.length > 3 && <button type="button" onClick={() => setExpanded(value => !value)}>
      {expanded ? "Thu gọn" : `Xem tất cả ${matches.length} nhóm`}
    </button>}
    {groups.length > 0 && <small className="practice-hint">Danh sách và tiến độ nhóm chỉ lưu trên thiết bị này.</small>}
    <GroupBackupPanel language={language} hasGroups={groups.length > 0} onRestored={updated => { setData({ groups: updated, saved: true }); clearFilters(); }} />
  </section>;
}

export function SaveCurrentGroup({ selection }: { selection: LibraryPracticeSelection }) {
  const getSaved = () => selection.groupId ? findSavedGroup(selection.userId, selection.workspaceId, selection.groupId) : undefined;
  const [group, setGroup] = useState(getSaved);
  const [status, setStatus] = useState<SaveGroupResult | undefined>();
  const [editing, setEditing] = useState(false);
  const [pinFailed, setPinFailed] = useState(false);
  if (group) return <div className="saved-group-save">
    {(group.name || group.category) && <div className="saved-group-info">
      {group.name && <strong>{group.name}</strong>}
      {group.category && <span className="saved-group-category">{group.category}</span>}
    </div>}
    {pinFailed && <p role="alert">Chưa lưu được thay đổi ghim nhóm. Hãy thử lại.</p>}
    <button type="button" className="saved-group-pin-detail" aria-pressed={group.pinnedAt !== undefined} onClick={() => {
      const result = setSavedGroupPinned(selection.userId, selection.workspaceId, group.selection.groupId, group.pinnedAt === undefined);
      setPinFailed(!result.saved);
      if (result.saved) setGroup(result.groups.find(entry => entry.selection.groupId === selection.groupId));
    }}><Pin size={16} aria-hidden="true" fill={group.pinnedAt !== undefined ? "currentColor" : "none"} /> {group.pinnedAt !== undefined ? "Bỏ ghim nhóm" : "Ghim nhóm"}</button>
    {editing ? <GroupEditor group={group} onCancel={() => setEditing(false)}
      onSaved={updated => {
        setGroup(updated.find(entry => entry.selection.groupId === selection.groupId));
        setEditing(false);
      }} /> :
      <button type="button" onClick={() => setEditing(true)}>
        <Pencil size={16} aria-hidden="true" /> {group.name ? "Đổi tên nhóm" : "Đặt tên nhóm"}
      </button>}
  </div>;
  return <div className="saved-group-save">
    <small className="practice-hint">Nhóm chưa được lưu để mở lại sau.</small>
    {status === "full" && <p role="alert">Đã đủ {savedGroupLimit} nhóm. Bỏ lưu một nhóm cũ để lưu nhóm này.</p>}
    {status === "unavailable" && <p role="alert">Chưa lưu được nhóm trên thiết bị.</p>}
    <button type="button" onClick={() => {
      const result = saveGroupSelection(selection);
      setStatus(result);
      if (result === "saved") setGroup(getSaved());
    }}>Lưu nhóm này</button>
  </div>;
}
