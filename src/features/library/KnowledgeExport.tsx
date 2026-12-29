import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Download } from "lucide-react";
import { knowledgeKinds } from "../../lib/validation/knowledge";
import {
  exportFilename, exportStatuses, makeKnowledgeCsv, makeKnowledgeJson,
  type ExportFormat, type ExportStatus,
} from "../../lib/validation/knowledgeExport";
import type { KnowledgeKind } from "../../types/knowledge";
import { loadKnowledgeExport } from "../../services/knowledgeExport";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { categories } from "./catalog";
import { readFilters } from "./filters";
import { recordBackupRequest } from "./backupRequest";

type OfflinePackModule = {
  savePreparedPack: (text: string) => Promise<number>;
  prepareReader: () => Promise<void>;
};

type Prepared = { filename: string; text: string; count: number; bytes: number; format: ExportFormat; fullBackup: boolean };

export default function KnowledgeExport() {
  const scope = useLibraryContext();
  const [params] = useSearchParams();
  return <ExportForm key={params.toString()} scope={scope} params={params} />;
}

function ExportForm({scope, params}: {scope: ReturnType<typeof useLibraryContext>; params: URLSearchParams}) {
  const { userId, workspaceId, language } = scope;
  const filters = readFilters(params);
  const hasFilters = !!(filters.search || filters.tagIds.length || filters.collectionId || filters.missingClassification);
  const [kind, setKind] = useState<KnowledgeKind | "all">(filters.kind ?? "all");
  const [format, setFormat] = useState<ExportFormat>("json");
  const [status, setStatus] = useState<ExportStatus>(
    filters.favorite && filters.memorized ? "favorite_remembered" : filters.favorite ? "favorite" : filters.memorized ? "remembered" : "all",
  );
  const [applyFilters, setApplyFilters] = useState(hasFilters);
  const [pending, setPending] = useState(false);
  const [offlineSaving, setOfflineSaving] = useState(false);
  const [offlineMessage, setOfflineMessage] = useState("");
  const [prepared, setPrepared] = useState<Prepared | null>(null);
  const [error, setError] = useState("");
  const alive = useRef(true);
  const running = useRef(false);
  const offlineRunning = useRef(false);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  function clear() { setPrepared(null); setError(""); setOfflineMessage(""); }
  async function prepare() {
    if (running.current || offlineRunning.current || (format === "csv" && kind === "all")) return;
    running.current = true;
    setPending(true);
    clear();
    try {
      const { items, relations } = await loadKnowledgeExport(workspaceId, userId, {
        kind, status, format,
        filters: applyFilters ? {
          search: filters.search, tagIds: filters.tagIds,
          collectionId: filters.collectionId, missingClassification: filters.missingClassification,
        } : undefined,
      }, () => alive.current);
      const date = new Date().toISOString();
      const text = format === "csv" && kind !== "all"
        ? makeKnowledgeCsv(items, kind)
        : makeKnowledgeJson(items, relations, language, date);
      if (alive.current) setPrepared({
        text, count: items.length, bytes: new TextEncoder().encode(text).byteLength,
        filename: exportFilename(language.language_code, kind, format, date), format,
        fullBackup: format === "json" && kind === "all" && status === "all" && !applyFilters,
      });
    } catch (cause) {
      if (alive.current) setError(
        cause instanceof Error && /^(Tối đa |Dữ liệu |Tệp vượt |Có quá |Phiên đăng nhập )/.test(cause.message)
          ? cause.message : "Không thể chuẩn bị tệp. Hãy kiểm tra kết nối và thử lại.",
      );
    } finally {
      running.current = false;
      if (alive.current) setPending(false);
    }
  }
  async function saveOffline() {
    if (!prepared?.count || prepared.format !== "json" || running.current || offlineRunning.current) return;
    offlineRunning.current = true;
    setOfflineSaving(true);
    setError("");
    setOfflineMessage("");
    try {
      // Same-origin public module, shared with the offline reader. The module projects
      // only learnable fields before a deliberate write; no full export is persisted.
      const modulePath = "/offline/pack-store.js";
      const offline = await import(/* @vite-ignore */ modulePath) as OfflinePackModule;
      if (!alive.current) return;
      const count = await offline.savePreparedPack(prepared.text);
      if (alive.current) setOfflineMessage("Đã lưu " + count + " thẻ. Đang chuẩn bị trang ngoại tuyến…");
      try {
        await offline.prepareReader();
        if (alive.current) setOfflineMessage("Đã lưu " + count + " thẻ. Trang ngoại tuyến đã sẵn sàng.");
      } catch {
        if (alive.current) setOfflineMessage("Đã lưu " + count + " thẻ, nhưng chưa chuẩn bị được giao diện. Mở trang ôn ngoại tuyến và chuẩn bị lại khi có mạng.");
      }
    } catch {
      if (alive.current) setError("Không thể lưu bộ ôn ngoại tuyến. Kiểm tra bộ nhớ thiết bị và phạm vi kiến thức, hoặc tải tệp JSON.");
    } finally {
      offlineRunning.current = false;
      if (alive.current) setOfflineSaving(false);
    }
  }
  function download() {
    if (!prepared?.count || pending || offlineSaving) return;
    try {
      const url = URL.createObjectURL(new Blob([prepared.text], {
        type: prepared.format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8",
      }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = prepared.filename;
      document.body.append(anchor);
      try {
        anchor.click();
        if (prepared.fullBackup) recordBackupRequest({ userId, workspaceId }, "knowledge");
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch { setError("Trình duyệt không thể tải tệp. Hãy thử lại."); }
  }
  return <>
    <LibraryBack to={"/library" + (params.toString() ? "?" + params.toString() : "")} />
    <header className="library-heading">
      <div>
        <p className="library-eyebrow">{language.native_name} / THƯ VIỆN</p>
        <h1>Xuất thư viện</h1>
        <p>Lưu bản sao kiến thức của không gian {language.name}.</p>
      </div>
    </header>
    <section className="card knowledge-export" aria-label="Thiết lập xuất thư viện">
      <fieldset disabled={pending || offlineSaving} className="export-fields">
        <label>Loại kiến thức
          <select value={kind} onChange={e => {
            const next = e.target.value as KnowledgeKind | "all";
            setKind(next);
            if (next === "all") setFormat("json");
            clear();
          }}>
            <option value="all">Tất cả loại</option>
            {knowledgeKinds.map(value => <option key={value} value={value}>{categories[value].label}</option>)}
          </select>
        </label>
        <label>Trạng thái
          <select value={status} onChange={e => { setStatus(e.target.value as ExportStatus); clear(); }}>
            {Object.entries(exportStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <label>Định dạng
          <select value={format} onChange={e => { setFormat(e.target.value as ExportFormat); clear(); }}>
            <option value="json">JSON – đầy đủ nội dung</option>
            <option value="csv" disabled={kind === "all"}>CSV – mở bằng Excel</option>
          </select>
        </label>
        {hasFilters && <label className="export-filter">
          <input type="checkbox" checked={applyFilters} onChange={e => { setApplyFilters(e.target.checked); clear(); }} />
          Dùng bộ lọc thư viện hiện tại
        </label>}
      </fieldset>
      <div className="export-note">
        {format === "json" ? <>
          <p>Giữ toàn bộ ví dụ, ghi chú, cấp độ, tags, chủ đề và trạng thái đã nhớ/yêu thích.</p>
          <p><Link to="/library/restore">Khôi phục bản sao JSON</Link> · <Link to="/library/history-export">Sao lưu lịch sử học FSRS</Link> riêng.</p>
          <p><a href="/offline/index.html">Mở trang ôn ngoại tuyến</a>. Có thể lưu bộ ôn ngay bên dưới sau khi chuẩn bị tệp JSON, không cần tải tệp xuống trước.</p>
          <p>Lưu ngoại tuyến sẽ thay bộ ôn cũ trên trình duyệt này. Chỉ lưu từ, nghĩa và cách đọc; không gắn với tài khoản, không mã hóa riêng. Không dùng trên máy chung. Giữ JSON gốc để dự phòng.</p>
        </> : <>
          <p>CSV dùng cùng các cột với mẫu nhập Excel/CSV. Chỉ giữ ví dụ đầu tiên, không gồm phân loại hay trạng thái học. Ký tự có thể chạy công thức được thêm dấu nháy để bảo vệ khi mở Excel.</p>
          <p>Khi nhập lại, hãy chia thành tối đa 200 mục và 1 MB mỗi tệp.</p>
        </>}
        <p>Tối đa 3.000 mục và 10 MB mỗi lần. Không gồm thùng rác hay lịch sử ôn tập. Tránh chỉnh sửa thư viện trong lúc xuất.</p>
      </div>
      <div className="metadata-actions">
        <button type="button" className="button primary" onClick={() => void prepare()} disabled={pending || offlineSaving}>
          {pending ? "Đang chuẩn bị…" : "Chuẩn bị tệp"}
        </button>
        {prepared && prepared.count > 0 && <button type="button" className="button" onClick={download} disabled={pending || offlineSaving}>
          <Download size={18} aria-hidden="true" /> Tải tệp
        </button>}
        {prepared && prepared.count > 0 && prepared.format === "json" && <button type="button" className="button" onClick={() => void saveOffline()} disabled={pending || offlineSaving}>
          {offlineSaving ? "Đang lưu ngoại tuyến…" : "Lưu / thay bộ ôn ngoại tuyến"}
        </button>}
      </div>
      {offlineMessage && <p role="status">{offlineMessage} {!offlineSaving && <a href="/offline/index.html">Mở trang ôn ngoại tuyến</a>}</p>}
      {error && <p role="alert" className="export-error">{error}</p>}
      <div role="status" aria-live="polite">
        {prepared && (prepared.count > 0 ? <>
          <strong>{prepared.count.toLocaleString("vi-VN")} mục · {Math.ceil(prepared.bytes / 1024).toLocaleString("vi-VN")} KB</strong>
          <p className="import-filename">{prepared.filename}</p>
        </> : <p>Không có kiến thức phù hợp. Hãy thay đổi phạm vi xuất.</p>)}
      </div>
    </section>
  </>;
}
