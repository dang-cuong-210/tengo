import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ListChecks, Pencil, Plus } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { groupPracticePath } from "../practice/librarySelection";
import { saveGroupSelection, readSavedGroups, savedGroupName, type SavedGroup } from "../practice/savedGroups";
import { appendGroupMembers, planGroupAddition } from "../practice/groupMembership";
import { knowledgeService } from "../../services/knowledge";
import { contentBatchLimit } from "../../services/bulkContent";
import { BulkContentEditor } from "./BulkContentEditor";
import {
  bulkActions,
  bulkKnowledgeEdit,
  bulkLimit,
  needsTarget,
  type BulkAction,
} from "../../services/bulkKnowledge";
import type { KnowledgeItem } from "../../types/knowledge";
import { useLibraryContext } from "./LibraryLayout";
import { useLibraryMetadata } from "./LibraryFilters";
import { KnowledgeList } from "./LibraryUI";
import { levelLabel } from "./levels";

export function BulkKnowledgeList({
  items,
  loadAll,
}: {
  items: KnowledgeItem[];
  loadAll: () => Promise<string[]>;
}) {
  const { userId, workspaceId, language, timezone } = useLibraryContext();
  const cache = useQueryClient();
  const navigate = useNavigate();
  const metadata = useLibraryMetadata();
  const [active, setActive] = useState(false);
  const [contentItems, setContentItems] = useState<KnowledgeItem[] | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [action, setAction] = useState<BulkAction>("level");
  const [target, setTarget] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [notice, setNotice] = useState("");
  const [selectionError, setSelectionError] = useState("");
  const [groupPicker, setGroupPicker] = useState(false);
  const [groupOptions, setGroupOptions] = useState<SavedGroup[]>([]);
  const [groupTarget, setGroupTarget] = useState("");
  const [groupLoadError, setGroupLoadError] = useState(false);
  const [addedGroup, setAddedGroup] = useState<SavedGroup>();
  const pickerRef = useRef<HTMLElement>(null);
  useEffect(() => {
    if (groupPicker && window.matchMedia("(max-width: 767px)").matches) {
      pickerRef.current?.scrollIntoView({ block: "center", behavior: "auto" });
    }
  }, [groupPicker]);
  const append = useMutation({
    mutationFn: ({ group, ids }: { group: SavedGroup; ids: string[] }) => appendGroupMembers(language, group, ids),
    onSuccess: ({ group, count, already }) => {
      setAddedGroup(group);
      setNotice(count ? `Đã thêm ${count} mục vào ${savedGroupName(group)}.${already ? " Bỏ qua " + already + " mục đã có." : ""}` : "Tất cả mục đã có trong nhóm; không tạo bản trùng.");
      setGroupPicker(false);
      setGroupOptions([]);
      setGroupTarget("");
    },
  });
  function openGroupPicker() {
    if (groupPicker && window.matchMedia("(max-width: 767px)").matches) pickerRef.current?.scrollIntoView({ block: "center" });
    const result = readSavedGroups(userId, workspaceId);
    setGroupOptions(result.groups);
    setGroupLoadError(!result.saved);
    setGroupTarget(result.groups.length === 1 ? result.groups[0].selection.groupId : "");
    setGroupPicker(true);
    setConfirming(false);
    setSelectionError("");
    setNotice("");
    setAddedGroup(undefined);
    append.reset();
  }
  const destination = groupOptions.find(group => group.selection.groupId === groupTarget);
  const addition = destination ? planGroupAddition(destination, selected) : undefined;
  const selectAll = useMutation({
    mutationFn: loadAll,
    onSuccess: (ids) => {
      setSelected(ids);
      setConfirming(false);
    },
    onError: () =>
      setSelectionError(
        "Không thể chọn toàn bộ (tối đa 1.000 mục). Hãy thu hẹp bộ lọc hoặc chọn từng mục.",
      ),
  });
  const save = useMutation({
    mutationFn: () => bulkKnowledgeEdit(workspaceId, selected, action, target),
    onSuccess: async (count) => {
      setSelected([]);
      setConfirming(false);
      setAddedGroup(undefined);
      setGroupPicker(false);
      setNotice("Đã cập nhật " + count + " mục.");
      setActive(false);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
        cache.invalidateQueries({
          queryKey: ["practice", userId, workspaceId],
        }),
        cache.invalidateQueries({
          queryKey: ["statistics", userId, workspaceId],
        }),
      ]);
    },
  });
  const loadContent = useMutation({
    mutationFn: async (ids: string[]) => {
      if (!ids.length || ids.length > contentBatchLimit) throw new Error("Too many items");
      const records = await knowledgeService.getMany(workspaceId, ids);
      const map = new Map(records.map(item => [item.id, item]));
      if (map.size !== ids.length || ids.some(id => !map.has(id))) throw new Error("Selection changed");
      return ids.map(id => map.get(id)!);
    },
    onSuccess: (items) => setContentItems(items),
    onError: () => setSelectionError("Không tải được tất cả mục đã chọn. Hãy kiểm tra lại lựa chọn."),
  });
  const busy = save.isPending || selectAll.isPending || loadContent.isPending || append.isPending;
  const visibleIds = [...new Set(items.map((item) => item.id))];
  const remainingVisible = visibleIds.filter((id) => !selected.includes(id));
  const choices = action.endsWith("_topic")
    ? (metadata.data?.collections.map((c) => ({ id: c.id, name: c.name })) ??
      [])
    : (metadata.data?.tags
        .filter((t) => action !== "level" || levelLabel(t.name))
        .map((t) => ({ id: t.id, name: levelLabel(t.name) ?? t.name })) ?? []);
  const chosen = choices.find((c) => c.id === target);
  const canApply = selected.length > 0 && (!needsTarget(action) || !!chosen);
  function toggle(id: string) {
    setConfirming(false);
    setNotice("");
    setSelectionError("");
    save.reset();
    if (!selected.includes(id) && selected.length >= bulkLimit) {
      setSelectionError("Tối đa 1.000 mục mỗi lần. Hãy bỏ chọn một số mục.");
      return;
    }
    setSelected((ids) =>
      ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id],
    );
  }
  function selectVisible() {
    setConfirming(false);
    setSelectionError("");
    save.reset();
    if (selected.length + remainingVisible.length > bulkLimit) {
      setSelectionError("Tối đa 1.000 mục mỗi lần. Hãy bỏ chọn một số mục.");
      return;
    }
    setSelected((ids) => [...new Set([...ids, ...visibleIds])]);
  }
  function cancel() {
    setActive(false);
    setSelected([]);
    setGroupPicker(false);
    setGroupTarget("");
    setAddedGroup(undefined);
    append.reset();
    setConfirming(false);
    setSelectionError("");
    save.reset();
  }
  if (contentItems) return (
    <BulkContentEditor items={contentItems} onClose={(saved) => {
      setContentItems(null);
      if (saved) {
        cancel();
        setNotice("Đã lưu nội dung " + saved + " mục.");
      }
    }} />
  );
  return (
    <div className="bulk-selection-layout">
      {notice && (
        <p role="status" className="bulk-notice">
          {notice}
          {addedGroup && <>{" "}<Link to={groupPracticePath(addedGroup.selection)} state={{ librarySelection: addedGroup.selection }}>Mở nhóm</Link></>}
        </p>
      )}
      {!active ? (
        <div className="metadata-actions">
          <button
            type="button"
            disabled={busy || !items.length}
            onClick={() => {
              setActive(true);
              setNotice("");
            }}
          >
            <ListChecks size={18} aria-hidden="true" /> Chọn nhiều
          </button>
        </div>
      ) : (
        <div className="card bulk-panel">
          <div className="bulk-heading">
            <strong>Đã chọn {selected.length} mục</strong>
            <button type="button" disabled={busy} onClick={cancel}>
              Hủy chọn
            </button>
          </div>
          <div className="metadata-actions">
            <button
              type="button"
              disabled={busy || !remainingVisible.length}
              onClick={selectVisible}
            >
              Chọn mục đang hiển thị ({visibleIds.length})
            </button>
            <button
              type="button"
              disabled={busy || !items.length}
              onClick={() => {
                setSelectionError("");
                setConfirming(false);
                save.reset();
                selectAll.mutate();
              }}
            >
              {selectAll.isPending ? "Đang chọn…" : "Chọn tất cả kết quả"}
            </button>
            <button
              type="button"
              disabled={busy || !selected.length}
              onClick={() => {
                setSelected([]);
                setConfirming(false);
                setSelectionError("");
                save.reset();
              }}
            >
              Bỏ chọn tất cả
            </button>
          </div>
          {selected.some((id) => !items.some((item) => item.id === id)) && (
            <small>Có mục đã chọn ở các trang chưa hiển thị.</small>
          )}
          {selectionError && <p role="alert">{selectionError}</p>}
          <div className="metadata-actions">
            <button type="button" disabled={busy || !selected.length || selected.length > contentBatchLimit}
              onClick={() => {
                setSelectionError("");
                setConfirming(false);
                loadContent.mutate([...selected]);
              }}>
              <Pencil size={17} aria-hidden="true" />
              {loadContent.isPending ? "Đang tải…" : "Chỉnh nội dung"}
            </button>
          </div>
          {groupPicker && <section className="bulk-confirm bulk-group-picker" ref={pickerRef} aria-label="Thêm vào nhóm đã lưu">
            <h3>Thêm vào nhóm đã lưu</h3>
            {groupLoadError ? <p role="alert">Không đọc được danh sách nhóm trên thiết bị.</p> : !groupOptions.length ?
              <p>Chưa có nhóm trong ngôn ngữ này. Chọn “Luyện nhóm đã chọn” để tạo nhóm mới.</p> : <>
                <div className="bulk-fields"><label>Nhóm luyện tập
                  <select aria-label="Nhóm luyện tập" value={groupTarget} disabled={busy} onChange={event => { setGroupTarget(event.target.value); append.reset(); }}>
                    <option value="">Chọn nhóm…</option>
                    {groupOptions.map(group => <option key={group.selection.groupId} value={group.selection.groupId}>
                      {group.pinnedAt !== undefined ? "Đã ghim · " : ""}{savedGroupName(group)}{group.category ? " · " + group.category : ""} ({group.selection.ids.length})
                    </option>)}
                  </select>
                </label></div>
                {addition && <p role="status">Thêm {addition.added.length} mục · {addition.already} mục đã có · Tổng {addition.ids.length}/{bulkLimit}</p>}
                {addition && addition.ids.length > bulkLimit && <p role="alert">Nhóm vượt giới hạn 1.000 mục. Bỏ chọn một số mục.</p>}
                {append.isError && <p role="alert">{append.error.message === "session" ? "Hãy kết thúc phiên luyện đang dở trước khi thêm vào nhóm." : append.error.message === "changed" ? "Nhóm hoặc kiến thức đã thay đổi. Hãy mở lại hộp chọn và kiểm tra danh sách." : "Không lưu được nhóm. Kiểm tra kết nối hoặc thử lại."}</p>}
                <div className="metadata-actions">
                  <button type="button" className="primary" disabled={busy || !destination || !selected.length || !addition || addition.ids.length > bulkLimit}
                    onClick={() => destination && append.mutate({ group: destination, ids: [...selected] })}>
                    {append.isPending ? "Đang thêm…" : "Xác nhận thêm"}
                  </button>
                  <button type="button" disabled={busy} onClick={openGroupPicker}>Tải lại nhóm</button>
                </div>
              </>}
            <button type="button" disabled={busy} onClick={() => { setGroupPicker(false); append.reset(); }}>Đóng</button>
          </section>}
          <small>Chỉnh nội dung tối đa {contentBatchLimit} mục mỗi lượt; phân loại tối đa 1.000 mục.</small>
          <div className="bulk-fields">
            <label>
              Thao tác
              <select
                aria-label="Thao tác"
                disabled={busy}
                value={action}
                onChange={(e) => {
                  setAction(e.target.value as BulkAction);
                  setTarget("");
                  setConfirming(false);
                  save.reset();
                }}
              >
                {Object.entries(bulkActions).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {needsTarget(action) && (
              <label>
                {action === "level"
                  ? "Cấp độ mới"
                  : action.endsWith("_topic")
                    ? "Chủ đề"
                    : "Tag"}
                <select
                  aria-label={
                    action === "level"
                      ? "Cấp độ mới"
                      : action.endsWith("_topic")
                        ? "Chủ đề"
                        : "Tag"
                  }
                  disabled={busy || metadata.isPending || metadata.isError}
                  value={target}
                  onChange={(e) => {
                    setTarget(e.target.value);
                    setConfirming(false);
                    save.reset();
                  }}
                >
                  <option value="">Chọn…</option>
                  {choices.map((choice) => (
                    <option key={choice.id} value={choice.id}>
                      {choice.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {action === "level" && (
            <small>Thay cấp độ cũ, giữ nguyên chủ đề và các tag khác.</small>
          )}
          {needsTarget(action) && metadata.isError && (
            <p role="alert">
              Không tải được danh mục.{" "}
              <button onClick={() => void metadata.refetch()}>Thử lại</button>
            </p>
          )}
          {needsTarget(action) && metadata.isSuccess && !choices.length && (
            <p>
              Chưa có danh mục phù hợp. Hãy tạo trong phần quản lý thư viện.
            </p>
          )}
          {save.isError && (
            <p role="alert">
              Không thể cập nhật. Chưa xác nhận thành công; kiểm tra kết nối và
              thử lại.
            </p>
          )}
          {confirming ? (
            <div className="bulk-confirm">
              <p>
                Xác nhận {bulkActions[action].toLowerCase()}
                {chosen ? ": " + chosen.name : ""} cho {selected.length} mục?
              </p>
              <div className="metadata-actions">
                <button
                  type="button"
                  className="primary"
                  disabled={busy || !canApply}
                  onClick={() => save.mutate()}
                >
                  {save.isPending ? "Đang lưu…" : "Xác nhận cập nhật"}
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirming(false)}
                >
                  Quay lại
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              className="primary"
              disabled={busy || !canApply}
              onClick={() => setConfirming(true)}
            >
              Áp dụng
            </button>
          )}
        </div>
      )}
      {active && <section className="bulk-group-toolbar" aria-label="Thao tác nhóm luyện tập">
        <small aria-live="polite">{selected.length} mục đã chọn</small>
        <div className="bulk-group-toolbar-actions">
          <button
              type="button"
              className="primary"
              disabled={busy || !selected.length}
              onClick={() => {
                const selection = { userId, workspaceId, groupId: crypto.randomUUID(), ids: [...selected] };
                saveGroupSelection(selection);
                navigate(groupPracticePath(selection), { state: { librarySelection: selection } });
              }}
            >
              <ListChecks size={17} aria-hidden="true" /> Luyện nhóm đã chọn
            </button>
            <button type="button" disabled={busy || !selected.length} onClick={openGroupPicker}>
              <Plus size={17} aria-hidden="true" /> Thêm vào nhóm đã lưu
            </button>
        </div>
      </section>}
      <KnowledgeList
        items={items}
        languageCode={language.language_code}
        timezone={timezone}
        selection={active ? { selected, toggle, disabled: busy } : undefined}
      />
    </div>
  );
}
