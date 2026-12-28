import { useMemo, useState } from "react";
import type { Language } from "../../types/domain";
import type { KnowledgeItem } from "../../types/knowledge";
import { knowledgeService } from "../../services/knowledge";
import { bulkLimit } from "../../services/bulkKnowledge";
import { categories, meaningPreview } from "../library/catalog";
import { editGroupMembers, readGroupProgress } from "./groupProgress";
import { findSavedGroup, groupSearchKey, savedGroupName, type SavedGroup } from "./savedGroups";
import { read } from "./resume";

export function GroupMembersEditor({ group, language, items, onCancel, onSaved }: {
  group: SavedGroup;
  language: Language;
  items: KnowledgeItem[];
  onCancel: () => void;
  onSaved: (group: SavedGroup) => void;
}) {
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
    if (view === "selected" && !selected.has(id)) return false;
    const item = known.get(id);
    const label = item ? item.title + " " + meaningPreview(item) + " " + categories[item.kind].label : "Mục không còn khả dụng";
    return !query || groupSearchKey(label).includes(query);
  });
  async function save() {
    setBusy(true);
    setError("");
    try {
      if (read(language)) throw new Error("session");
      if (added.length) {
        const latest: KnowledgeItem[] = [];
        for (let index = 0; index < added.length; index += 50) {
          latest.push(...await knowledgeService.getMany(language.id, added.slice(index, index + 50)));
        }
        const valid = new Set(latest.filter(item => item.user_id === language.user_id &&
          item.language_id === language.id && item.deleted_at === null && item.memorized_at === null).map(item => item.id));
        if (added.some(id => !valid.has(id))) throw new Error("changed");
      }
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
  return <section className="card group-members-editor" aria-label="Sửa danh sách nhóm">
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
    <p role="status">{chosen.length}/{bulkLimit} mục · Thêm {added.length} · Bỏ {removed.length}</p>
    {rows.length === 0 && <p>Không có mục phù hợp.</p>}
    <div className="group-member-list">
      {rows.slice(0, limit).map(id => {
        const item = known.get(id);
        const checked = selected.has(id);
        const title = item?.title ?? "Mục không còn khả dụng";
        return <label className="group-member-row" key={id}>
          <input type="checkbox" aria-label={"Chọn mục: " + title}
            checked={checked} disabled={busy || (!checked && (!item || chosen.length >= bulkLimit))}
            onChange={() => {
              setError("");
              setChosen(ids => ids.includes(id) ? ids.filter(value => value !== id) : [...ids, id]);
            }} />
          <div><strong>{title}</strong>
            {item && <small>{categories[item.kind].label} · {meaningPreview(item)}</small>}
            {completed.has(id) && initial.has(id) && <small>Đã luyện</small>}
          </div>
        </label>;
      })}
    </div>
    {rows.length > limit && <button type="button" disabled={busy} onClick={() => setLimit(value => value + 30)}>Xem thêm ({rows.length - limit})</button>}
    {!chosen.length && <p role="status">Nhóm cần tối thiểu 1 mục.</p>}
    {error && <p role="alert">{error}</p>}
    <div className="saved-group-editor-actions">
      <button type="button" className="primary" disabled={busy || !chosen.length || (!added.length && !removed.length)} onClick={() => void save()}>
        {busy ? "Đang lưu…" : "Lưu danh sách"}
      </button>
      <button type="button" disabled={busy} onClick={onCancel}>Hủy</button>
    </div>
  </section>;
}
