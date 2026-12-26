// Deliberately narrow, read-only OOXML workbook support. No formula evaluation,
// external links, macros, or extraction to disk. Bound each decompressed XML part.
import { importByteLimit, importRowLimit, type ImportRecord } from "./knowledgeImport";

const xmlLimit = 4 * 1024 * 1024;
const zipEntryLimit = 256;
const sheetLimit = 50;
const columnLimit = 32;
const utf8 = new TextDecoder("utf-8", { fatal: true });

type Entry = { flags: number; method: number; crc: number; packed: number; size: number; offset: number };
const crcTable = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = (n & 1) ? (0xedb88320 ^ (n >>> 1)) : n >>> 1;
  return n >>> 0;
});
function crc32(bytes: Uint8Array) {
  let value = 0xffffffff;
  for (const byte of bytes) value = crcTable[(value ^ byte) & 255] ^ (value >>> 8);
  return (value ^ 0xffffffff) >>> 0;
}
function badZip(): never { throw new Error("Tệp Excel bị hỏng hoặc dùng định dạng ZIP không được hỗ trợ."); }
function validPath(path: string) {
  return path.length > 0 && !/[\\\0]/.test(path) && !path.startsWith("/") &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}
class Archive {
  private readonly view: DataView;
  private readonly entries = new Map<string, Entry>();
  private readonly directory: number;
  constructor(private readonly bytes: ArrayBuffer) {
    if (bytes.byteLength > importByteLimit) throw new Error("Tệp quá lớn (tối đa 1 MB).");
    this.view = new DataView(bytes);
    const v = this.view, length = bytes.byteLength;
    if (length < 22) badZip();
    let end = length - 22;
    const lower = Math.max(0, end - 65535);
    while (end >= lower && (v.getUint32(end, true) !== 0x06054b50 ||
      end + 22 + v.getUint16(end + 20, true) !== length)) end--;
    if (end < lower) badZip();
    const n = v.getUint16(end + 10, true), size = v.getUint32(end + 12, true);
    this.directory = v.getUint32(end + 16, true);
    if (v.getUint16(end + 4, true) || v.getUint16(end + 6, true) ||
      v.getUint16(end + 8, true) !== n || n > zipEntryLimit || !n ||
      this.directory + size !== end) badZip();
    let cursor = this.directory;
    for (let i = 0; i < n; i++) {
      if (cursor + 46 > end || v.getUint32(cursor, true) !== 0x02014b50) badZip();
      const nameLength = v.getUint16(cursor + 28, true),
        extraLength = v.getUint16(cursor + 30, true), commentLength = v.getUint16(cursor + 32, true);
      const next = cursor + 46 + nameLength + extraLength + commentLength;
      if (next > end || v.getUint16(cursor + 34, true)) badZip();
      const name = utf8.decode(new Uint8Array(bytes, cursor + 46, nameLength));
      const entry = {
        flags: v.getUint16(cursor + 8, true), method: v.getUint16(cursor + 10, true),
        crc: v.getUint32(cursor + 16, true), packed: v.getUint32(cursor + 20, true),
        size: v.getUint32(cursor + 24, true), offset: v.getUint32(cursor + 42, true),
      };
      if (!validPath(name.endsWith("/") ? name.slice(0, -1) : name) ||
        this.entries.has(name) || entry.offset >= this.directory || entry.packed > length ||
        entry.size === 0xffffffff || (entry.flags & 0x2041)) badZip();
      this.entries.set(name, entry);
      cursor = next;
    }
    if (cursor !== end) badZip();
  }

  async read(path: string): Promise<Uint8Array> {
    const e = this.entries.get(path);
    if (!e) throw new Error("Tệp Excel thiếu phần dữ liệu cần thiết.");
    if (e.size > xmlLimit) throw new Error("Dữ liệu Excel sau giải nén quá lớn. Hãy chia nhỏ tệp.");
    const v = this.view, o = e.offset;
    if (o + 30 > this.directory || v.getUint32(o, true) !== 0x04034b50 ||
      v.getUint16(o + 6, true) !== e.flags || v.getUint16(o + 8, true) !== e.method) badZip();
    const nameLength = v.getUint16(o + 26, true), start = o + 30 + nameLength + v.getUint16(o + 28, true);
    if (start > this.directory || start + e.packed > this.directory) badZip();
    if (utf8.decode(new Uint8Array(this.bytes, o + 30, nameLength)) !== path) badZip();
    const packed = this.bytes.slice(start, start + e.packed);
    let result: Uint8Array;
    if (e.method === 0) {
      result = new Uint8Array(packed);
    } else if (e.method === 8) {
      if (typeof DecompressionStream !== "function") throw new Error("Trình duyệt không hỗ trợ giải nén Excel. Hãy dùng CSV UTF-8.");
      const reader = new Blob([packed]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
      const data = new Uint8Array(e.size);
      let offset = 0;
      try {
        while (true) {
          const chunk = await reader.read();
          if (chunk.done) break;
          if (offset + chunk.value.byteLength > e.size || offset + chunk.value.byteLength > xmlLimit) {
            await reader.cancel();
            badZip();
          }
          data.set(chunk.value, offset);
          offset += chunk.value.byteLength;
        }
        if (offset !== e.size) badZip();
      } finally {
        reader.releaseLock();
      }
      result = data;
    } else {
      throw new Error("Kiểu nén Excel không được hỗ trợ. Hãy lưu lại dưới dạng .xlsx hoặc CSV.");
    }
    if (result.byteLength !== e.size || crc32(result) !== e.crc) badZip();
    return result;
  }
  async xml(path: string, root: string) {
    const text = utf8.decode(await this.read(path));
    if (/<!\s*(?:DOCTYPE|ENTITY)/i.test(text)) throw new Error("Tệp Excel chứa XML không được hỗ trợ.");
    const document = new DOMParser().parseFromString(text, "application/xml");
    if (document.documentElement.localName !== root ||
      document.getElementsByTagNameNS("*", "parsererror").length)
      throw new Error("XML trong tệp Excel không hợp lệ.");
    return document.documentElement;
  }
}

function children(node: Element, name: string) {
  return Array.from(node.children).filter((child) => child.localName === name);
}
function child(node: Element, name: string) {
  return children(node, name)[0];
}
function resolveTarget(base: string, target: string) {
  const decoded = decodeURIComponent(target);
  if (!decoded || /[\\\0:?#]/.test(decoded)) throw new Error("Đường dẫn dữ liệu Excel không hợp lệ.");
  const parts = decoded.startsWith("/") ? [] : base.split("/").slice(0, -1).filter(Boolean);
  for (const part of decoded.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (!parts.length) throw new Error("Đường dẫn dữ liệu Excel không hợp lệ.");
      parts.pop();
    } else parts.push(part);
  }
  const path = parts.join("/");
  if (!validPath(path)) throw new Error("Đường dẫn dữ liệu Excel không hợp lệ.");
  return path;
}
function relsPath(part: string) {
  const index = part.lastIndexOf("/");
  return part.slice(0, index + 1) + "_rels/" + part.slice(index + 1) + ".rels";
}
type Relationship = { type: string; path: string };
async function relationships(archive: Archive, part: string) {
  const xml = await archive.xml(part ? relsPath(part) : "_rels/.rels", "Relationships");
  const rels = new Map<string, Relationship>();
  for (const rel of children(xml, "Relationship")) {
    if (rel.getAttribute("TargetMode") === "External") continue;
    const id = rel.getAttribute("Id"), type = rel.getAttribute("Type"), target = rel.getAttribute("Target");
    if (!id || !type || !target || rels.has(id)) throw new Error("Liên kết dữ liệu Excel không hợp lệ.");
    rels.set(id, { type, path: resolveTarget(part, target) });
  }
  return rels;
}
function decodeExcelText(text: string) {
  // OOXML escape sequences are decoded once; escaped literal underscores stay literal.
  return text.replace(/_x([A-Fa-f0-9]{4})_/g, (_, code: string) => String.fromCharCode(parseInt(code, 16)));
}
function stringText(element: Element) {
  return decodeExcelText(Array.from(element.children).flatMap((part) =>
    part.localName === "t" ? [part.textContent ?? ""] :
      part.localName === "r" ? children(part, "t").map(t => t.textContent ?? "") : []
  ).join(""));
}
function colIndex(value: string) {
  let index = 0;
  for (const char of value) index = index * 26 + char.charCodeAt(0) - 64;
  return index - 1;
}
function intValue(value: string | null, fallback: number) {
  if (value === null) return fallback;
  if (!/^[1-9]\d*$/.test(value)) throw new Error("Chỉ số dòng Excel không hợp lệ.");
  const n = Number(value);
  if (!Number.isSafeInteger(n)) throw new Error("Chỉ số dòng Excel không hợp lệ.");
  return n;
}
function toCsv(records: ImportRecord[]) {
  const quote = (value: string) => /[",\r\n]/.test(value) ? '"' + value.replaceAll('"', '""') + '"' : value;
  const csv = records.map(row => row.cells.map(quote).join(",")).join("\n");
  if (new TextEncoder().encode(csv).byteLength > importByteLimit)
    throw new Error("Dữ liệu Excel sau chuyển đổi vượt quá 1 MB.");
  if (csv.includes("\0")) throw new Error("Tệp có ký tự không hợp lệ.");
  return csv;
}

export type ExcelSheet = { id: string; name: string };
export type ExcelWorkbook = {
  sheets: ExcelSheet[];
  readSheet: (id: string) => Promise<{ records: ImportRecord[]; csv: string }>;
};
export async function readExcelWorkbook(bytes: ArrayBuffer): Promise<ExcelWorkbook> {
  const archive = new Archive(bytes);
  const root = await relationships(archive, "");
  const main = Array.from(root.values()).find(rel => rel.type.endsWith("/officeDocument"));
  if (!main) throw new Error("Không tìm thấy workbook Excel.");
  const workbook = await archive.xml(main.path, "workbook");
  const rels = await relationships(archive, main.path);
  const sheetList = child(workbook, "sheets");
  if (!sheetList) throw new Error("Không tìm thấy trang tính.");
  const sheets: ExcelSheet[] = [];
  const paths = new Map<string, string>();
  for (const sheet of children(sheetList, "sheet")) {
    if (sheet.getAttribute("state") === "hidden" || sheet.getAttribute("state") === "veryHidden") continue;
    const id = Array.from(sheet.attributes).find(attr => attr.localName === "id" && attr.namespaceURI?.includes("/relationships"))?.value;
    const relation = id ? rels.get(id) : undefined;
    if (!id || !relation || !relation.type.endsWith("/worksheet")) continue;
    if (paths.has(id)) throw new Error("Mã trang tính Excel bị trùng.");
    sheets.push({ id, name: sheet.getAttribute("name") || "Trang tính " + (sheets.length + 1) });
    paths.set(id, relation.path);
  }
  if (!sheets.length) throw new Error("Không tìm thấy trang tính hiển thị.");
  if (sheets.length > sheetLimit) throw new Error("Tệp có quá nhiều trang tính (tối đa 50).");
  const shared = Array.from(rels.values()).find(rel => rel.type.endsWith("/sharedStrings"));
  let strings: string[] | undefined;
  async function sharedStrings() {
    if (!strings) {
      if (!shared) throw new Error("Thiếu bảng văn bản trong tệp Excel.");
      const xml = await archive.xml(shared.path, "sst");
      const elements = children(xml, "si");
      if (elements.length > 50000) throw new Error("Tệp chứa quá nhiều ô văn bản. Hãy chia nhỏ tệp.");
      strings = elements.map(stringText);
    }
    return strings;
  }
  async function cellValue(cell: Element) {
    if (child(cell, "f")) throw new Error("Trang tính chứa công thức. Hãy dán dưới dạng giá trị rồi nhập lại.");
    const type = cell.getAttribute("t") ?? "n";
    const v = child(cell, "v")?.textContent ?? "";
    if (type === "inlineStr") {
      const inline = child(cell, "is");
      return inline ? stringText(inline) : "";
    }
    if (type === "s") {
      if (!/^\d+$/.test(v)) throw new Error("Chỉ số văn bản Excel không hợp lệ.");
      const value = (await sharedStrings())[Number(v)];
      if (value === undefined) throw new Error("Chỉ số văn bản Excel không hợp lệ.");
      return value;
    }
    if (type === "e") throw new Error("Trang tính chứa ô lỗi Excel. Hãy sửa trước khi nhập.");
    if (type === "b") return v === "1" ? "TRUE" : v === "0" ? "FALSE" : "";
    if (["n", "str", "d"].includes(type)) return decodeExcelText(v);
    throw new Error("Kiểu ô Excel không được hỗ trợ.");
  }
  return {
    sheets,
    async readSheet(id) {
      const path = paths.get(id);
      if (!path) throw new Error("Trang tính không tồn tại.");
      const xml = await archive.xml(path, "worksheet");
      const data = child(xml, "sheetData");
      if (!data) throw new Error("Trang tính không có dữ liệu.");
      const records: ImportRecord[] = [];
      let last = 0;
      for (const row of children(data, "row")) {
        const line = intValue(row.getAttribute("r"), last + 1);
        if (line <= last || line > 1048576) throw new Error("Thứ tự dòng Excel không hợp lệ.");
        last = line;
        const cells: string[] = [];
        const used = new Set<number>();
        let previous = -1;
        for (const cell of children(row, "c")) {
          const ref = cell.getAttribute("r");
          const match = ref?.match(/^([A-Z]{1,3})([1-9]\d*)$/);
          if (ref && (!match || Number(match[2]) !== line)) throw new Error("Địa chỉ ô Excel không hợp lệ.");
          const index = match ? colIndex(match[1]) : previous + 1;
          if (index > 16383 || used.has(index)) throw new Error("Địa chỉ ô Excel không hợp lệ.");
          used.add(index);
          previous = index;
          const value = await cellValue(cell);
          if (!value) continue;
          if (index >= columnLimit) throw new Error("Trang tính có quá nhiều cột dữ liệu (tối đa 32).");
          while (cells.length <= index) cells.push("");
          cells[index] = value;
        }
        if (!cells.some(value => value.trim())) continue;
        records.push({ line, cells });
        if (records.length > importRowLimit + 1) throw new Error("Tối đa 200 mục mỗi lần nhập; hãy chia tệp.");
      }
      // Sparse Excel cells omitted at the end of a row are empty, not missing columns.
      const width = records[0]?.cells.length ?? 0;
      for (const row of records) while (row.cells.length < width) row.cells.push("");
      return { records, csv: toCsv(records) };
    },
  };
}
