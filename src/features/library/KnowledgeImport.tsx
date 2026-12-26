import { useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Download, FileUp } from "lucide-react";
import {
  knowledgeKinds,
  knowledgeKindSchema,
  type ValidKnowledgeInput,
} from "../../lib/validation/knowledge";
import {
  importByteLimit,
  importRowLimit,
  importColumns,
  importTemplate,
  parseImport,
  parseImportRecords,
  type ImportRecord,
  type ImportRow,
} from "../../lib/validation/knowledgeImport";
import { readExcelWorkbook, type ExcelWorkbook } from "../../lib/validation/xlsxImport";
import { checkImportDuplicates, createImportBatch } from "../../services/knowledgeImport";
import { useLibraryContext } from "./LibraryLayout";
import { LibraryBack } from "./LibraryUI";
import { categories } from "./catalog";
import type { KnowledgeKind } from "../../types/knowledge";

function downloadTemplate(kind: KnowledgeKind) {
  const url = URL.createObjectURL(new Blob([importTemplate(kind)], {
    type: "text/csv;charset=utf-8",
  }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "tengo-" + kind + ".csv";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function KnowledgeImport() {
  const { userId, workspaceId, language } = useLibraryContext();
  const [params] = useSearchParams();
  const initial = knowledgeKindSchema.safeParse(params.get("kind"));
  const [kind, setKind] = useState<KnowledgeKind>(initial.success ? initial.data : "vocabulary");
  const [source, setSource] = useState("");
  const [workbook, setWorkbook] = useState<ExcelWorkbook | null>(null);
  const [workbookName, setWorkbookName] = useState("");
  const [selectedSheet, setSelectedSheet] = useState("");
  const [excelRecords, setExcelRecords] = useState<ImportRecord[] | null>(null);
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [error, setError] = useState("");
  const [reading, setReading] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const cache = useQueryClient();
  const check = useMutation({
    mutationFn: async (parsed: ImportRow[]) => {
      const values = parsed.flatMap((row) => row.input ? [row.input] : []);
      const duplicates = values.length
        ? await checkImportDuplicates(workspaceId, values)
        : [];
      let i = 0;
      return parsed.map((row) => {
        if (!row.input) return row;
        return duplicates[i++]
          ? { ...row, input: undefined, duplicate: true, issue: "Đã có trong thư viện." }
          : row;
      });
    },
    onSuccess: (checked) => setRows(checked),
    onError: () => setError("Không kiểm tra được mục trùng trong thư viện. Hãy thử lại."),
  });
  const save = useMutation({
    mutationFn: (values: ValidKnowledgeInput[]) => createImportBatch(workspaceId, values),
    onSuccess: async (count) => {
      setSaved(count);
      setRows(null);
      setSource("");
      setWorkbook(null);
      setWorkbookName("");
      setSelectedSheet("");
      setExcelRecords(null);
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["library", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["practice", userId, workspaceId] }),
        cache.invalidateQueries({ queryKey: ["statistics", userId, workspaceId] }),
      ]);
    },
    onError: (problem) => {
      setRows(null);
      setError(
        problem && typeof problem === "object" && "code" in problem && problem.code === "23505"
          ? "Thư viện vừa có mục trùng. Lô nhập không được lưu; hãy kiểm tra lại."
          : "Chưa xác nhận được kết quả nhập. Hãy kiểm tra lại trước khi thử tiếp để không nhập trùng.",
      );
    },
  });
  const busy = reading || check.isPending || save.isPending;
  const ready = rows?.flatMap((row) => row.input ? [row.input] : []) ?? [];
  const duplicates = rows?.filter((row) => row.duplicate).length ?? 0;
  const invalid = (rows?.length ?? 0) - ready.length - duplicates;
  const columns = importColumns[kind];

  function resetPreview() {
    setRows(null);
    setSaved(null);
    setError("");
    check.reset();
    save.reset();
  }
  function preview() {
    resetPreview();
    try {
      check.mutate(excelRecords ? parseImportRecords(excelRecords, kind) : parseImport(source, kind));
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : "Dữ liệu không hợp lệ.");
    }
  }

  async function loadSheet(book: ExcelWorkbook, id: string) {
    setSelectedSheet(id);
    setSource("");
    setExcelRecords(null);
    const data = await book.readSheet(id);
    setSource(data.csv);
    setExcelRecords(data.records);
  }
  function fileError(problem: unknown) {
    if (problem instanceof Error && !(problem instanceof TypeError) && problem.name !== "SyntaxError") return problem.message;
    return "Không đọc được tệp. Hãy sử dụng Excel .xlsx hoặc CSV UTF-8.";
  }

  return (
    <>
      <LibraryBack />
      <header className="library-heading">
        <div>
          <h1>Nhập kiến thức</h1>
          <p>Không gian {language.name} · Excel (.xlsx), CSV hoặc dữ liệu dán từ bảng tính.</p>
          <Link to="/library/restore">Khôi phục bản sao JSON</Link>
        </div>
      </header>
      <section className="card metadata-form knowledge-import" aria-label="Nguồn dữ liệu">
        <label>
          Loại kiến thức
          <select aria-label="Loại kiến thức" value={kind} disabled={busy}
            onChange={(event) => {
              const parsed = knowledgeKindSchema.safeParse(event.target.value);
              if (!parsed.success) return;
              setKind(parsed.data);
              resetPreview();
            }}>
            {knowledgeKinds.map((value) => <option key={value} value={value}>{categories[value].label}</option>)}
          </select>
        </label>
        <div className="metadata-actions">
          <button type="button" disabled={busy} onClick={() => downloadTemplate(kind)}>
            <Download size={18} aria-hidden="true" /> Tải mẫu CSV
          </button>
        </div>
        <small>Cột bắt buộc: {columns.required.join(", ")}. Các cột tùy chọn có trong mẫu.</small>
        <small>Dùng dấu | để ngăn cách nhiều âm On/Kun, từ loại hoặc bộ thủ.</small>
        <label>
          <span><FileUp size={18} aria-hidden="true" /> Chọn tệp Excel/CSV/TSV</span>
          <input type="file" aria-label="Chọn tệp Excel/CSV/TSV"
            accept=".xlsx,.csv,.tsv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv,text/tab-separated-values,text/plain"
            disabled={busy}
            onChange={async (event) => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = "";
              if (!file) return;
              resetPreview();
              setSource("");
              setWorkbook(null);
              setWorkbookName("");
              setSelectedSheet("");
              setExcelRecords(null);
              if (file.size > importByteLimit) {
                setError("Tệp quá lớn (tối đa 1 MB).");
                return;
              }
              if (/\.(xls|xlsm|xlsb)$/i.test(file.name)) {
                setError("Hãy lưu tệp dưới dạng Excel .xlsx hoặc CSV UTF-8.");
                return;
              }
              setReading(true);
              try {
                const bytes = await file.arrayBuffer();
                if (/\.xlsx$/i.test(file.name)) {
                  const book = await readExcelWorkbook(bytes);
                  setWorkbook(book);
                  setWorkbookName(file.name);
                  await loadSheet(book, book.sheets[0].id);
                } else {
                  setSource(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
                }
              } catch (problem) {
                setError(fileError(problem));
              } finally {
                setReading(false);
              }
            }} />
        </label>
        {workbook && (
          <div className="import-workbook">
            <small className="import-filename">{workbookName}</small>
            <label>
              Trang tính
              <select aria-label="Trang tính" value={selectedSheet} disabled={busy}
                onChange={async (event) => {
                  const id = event.target.value;
                  if (!excelRecords && source.trim() && !window.confirm("Đổi trang tính sẽ bỏ dữ liệu đang chỉnh. Tiếp tục?")) return;
                  resetPreview();
                  setReading(true);
                  try { await loadSheet(workbook, id); }
                  catch (problem) { setError(fileError(problem)); }
                  finally { setReading(false); }
                }}>
                {workbook.sheets.map(sheet => <option key={sheet.id} value={sheet.id}>{sheet.name}</option>)}
              </select>
            </label>
            <small>Chỉ đọc giá trị trong một trang tính. Không chạy công thức; file được đọc ngay trên thiết bị.</small>
          </div>
        )}
        {reading && <p role="status">Đang đọc tệp…</p>}
        <label>
          Dữ liệu (hoặc dán từ Excel)
          <textarea aria-label="Dữ liệu nhập" value={source} disabled={busy}
            maxLength={importByteLimit}
            rows={8}
            placeholder={importTemplate(kind).replace(/^\uFEFF/, "").trimEnd()}
            onChange={(event) => { setSource(event.target.value); setExcelRecords(null); resetPreview(); }} />
        </label>
        <small>Tối đa {importRowLimit} mục và 1 MB mỗi lượt. Không ghi đè kiến thức đã có.</small>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="metadata-actions">
          <button type="button" className="primary" disabled={busy || !source.trim()} onClick={preview}>
            {check.isPending ? "Đang kiểm tra…" : "Kiểm tra và xem trước"}
          </button>
        </div>
      </section>
      {saved !== null && (
        <section className="card metadata-form" role="status">
          <h2>Đã nhập {saved} mục.</h2>
          <Link className="button" to="/library/category/all?missing=either">Phân loại kiến thức</Link>
          <Link to="/library">Về thư viện</Link>
        </section>
      )}
      {rows && (
        <section className="card metadata-form" aria-label="Kết quả xem trước">
          <h2>Xem trước</h2>
          <p role="status">Sẵn sàng: {ready.length} · Trùng: {duplicates} · Lỗi: {invalid}</p>
          <ul className="import-preview-list">
            {rows.map((row) => (
              <li key={row.line}>
                <strong>Dòng {row.line}: {row.title || "(Trống)"}</strong>
                {row.input?.meaning && <span className="import-meaning">{row.input.meaning}</span>}
                <small>{row.input ? "Sẵn sàng nhập" : row.issue}</small>
              </li>
            ))}
          </ul>
          <p>Chỉ nhập các dòng sẵn sàng; dòng trùng hoặc lỗi sẽ không được lưu.</p>
          <button type="button" className="primary" disabled={busy || !ready.length}
            onClick={() => save.mutate(ready)}>
            {save.isPending ? "Đang nhập…" : "Xác nhận nhập " + ready.length + " mục"}
          </button>
        </section>
      )}
    </>
  );
}
