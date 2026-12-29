import { useEffect, useMemo, useRef, useState } from "react";
import type { Language } from "../../types/domain";
import type { KnowledgeItem } from "../../types/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { categories, meaningPreview } from "../library/catalog";
import { editGroupMembers, readGroupProgress } from "./groupProgress";
import { findSavedGroup, groupSearchKey, savedGroupName, type SavedGroup } from "./savedGroups";
import { read } from "./resume";
import { validateGroupAdditions } from "./groupMembership";

export function GroupMembersEditor({ group, language, items, onCancel, onSaved }: {
  group: SavedGroup;
  language: Language;
  items: KnowledgeItem[];
  onCancel: () => void;
  onSaved: (group: SavedGroup) => void;
}) {
  const editorRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (window.matchMedia("(max-width: 767px)").matches) editorRef.current?.scrollIntoView({ block: "start" });
  }, []);
  const original = group.selection.ids;
  const [chosen, setChosen] = useState(original);
  const [search, setSearch] = useState("");
  const [view, setView] = useState("selected");
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const known = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const selected = new Set(chosen);
  const initial = new Set(original);
  const completed = new Set(readGroupProgress(group.selection).completed);
  const added = chosen.filter(id => !initial.has(id));
  const removed = original.filter(id => !selected.has(id));
  const query = groupSearchKey(search);
  const rows = [...new Set([...original, ...items.map(item => item.id)])].filter(id => {
    if (view === "selected" && !selected.has(id) && !initial.has(id)) return false;
    const item = known.get(id);
    const label = item ? item.title + " " + meaningPreview(item) + " " + categories[item.kind].label : "Mục không còn khả dụng";
    return !query || groupSearchKey(label).includes(query);
  });
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (read(language)) throw new Error("session");
      await validateGroupAdditions(language, added);
      if (read(language)) throw new Error("session");
      if (!editGroupMembers(group, chosen)) throw new Error("storage");
      const updated = findSavedGroup(language.user_id, language.id, group.selection.groupId);
      if (!updated) throw new Error("storage");
      onSaved(updated);
    } catch (failure) {
      setError(failure instanceof Error && failure.message === "session"
        ? "Hãy kết thúc phiên đang dở trước khi sửa nhóm."
        : failure instanceof Error && failure.message === "changed"
          ? "Một số mục mới không còn khả dụng. Hủy và mở lại nhóm để tải danh sách mới."
          : "Không lưu được thay đổi. Kiểm tra kết nối hoặc mở lại nhóm; tiến độ cũ không bị ghi đè.");
    } finally {
      setBusy(false);
    }
  }
  return <section className="card group-members-editor" ref={editorRef} aria-label="Sửa danh sách nhóm">
    <h2>Sửa danh sách nhóm</h2>
    <strong>{savedGroupName(group)}</strong>
    <p className="practice-hint">Bỏ mục khỏi nhóm không xóa kiến thức hay lịch FSRS. Các mục giữ lại bảo toàn tiến độ; mục thêm lại được luyện như mục mới.</p>
    <div className="group-members-tabs">
      <button type="button" aria-pressed={view === "selected"} disabled={busy} onClick={() => { setView("selected"); setLimit(30); }}>Trong nhóm ({chosen.length})</button>
      <button type="button" aria-pressed={view === "all"} disabled={busy} onClick={() => { setView("all"); setLimit(30); }}>Tất cả mục</button>
    </div>
    <label>Tìm kiến thức
      <input type="search" aria-label="Tìm kiến thức" placeholder="Từ, nghĩa hoặc loại mục" value={search} disabled={busy}
        onChange={event => { setSearch(event.target.value); setLimit(30); }} />
    </label>
    {rows.length === 0 && <p>Không có mục phù hợp.</p>}
    <div className="group-member-list">
      {rows.slice(0, limit).map(id => {
        const item = known.get(id);
        const checked = selected.has(id);
        const title = item?.title ?? "Mục không còn khả dụng";
        return <label className="group-member-row" key={id}>
          <input type="checkbox" aria-label={"Chọn mục: " + title}
            checked={checked} disabled={busy || (!checked && ((!item && !initial.has(id)) || chosen.length >= bulkLimit))}
            onChange={() => {
              setError("");
              setChosen(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
            }} />
          <div><strong>{title}</strong>
            {item && <small>{categories[item.kind].label} · {meaningPreview(item)}</small>}
            {initial.has(id) && !checked ? <small>Sẽ bỏ khỏi nhóm</small> : completed.has(id) && initial.has(id) && <small>Đã luyện</small>}
          </div>
        </label>;
      })}
    </div>
    {rows.length > limit && <button type="button" disabled={busy} onClick={() => setLimit(value => value + 30)}>Xem thêm ({rows.length - limit})</button>}
    <div className="group-members-footer">
      <p role="status">{chosen.length}/{bulkLimit} mục · Thêm {added.length} · Bỏ {removed.length}</p>
      {!chosen.length && <p role="status">Nhóm cần tối thiểu 1 mục.</p>}
      {error && <p role="alert">{error}</p>}
      <div className="saved-group-editor-actions">
      <button type="button" className="primary" disabled={busy || !chosen.length || (!added.length && !removed.length)} onClick={() => void save()}>
        {busy ? "Đang lưu…" : "Lưu danh sách"}
      </button>
        <button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
      </div>
    </div>
  </section>;
}
