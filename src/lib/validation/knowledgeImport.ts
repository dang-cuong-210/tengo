import {
  knowledgeInputSchema,
  type ValidKnowledgeInput,
} from "./knowledge";
import type { KnowledgeKind } from "../../types/knowledge";

export const importRowLimit = 200;
export const importByteLimit = 1024 * 1024;

type ColumnSpec = { required: string[]; optional: string[] };
const common = ["notes", "example", "example_translation"];
export const importColumns: Record<KnowledgeKind, ColumnSpec> = {
  vocabulary: {
    required: ["title", "meaning"],
    optional: ["reading", "part_of_speech", ...common],
  },
  grammar: {
    required: ["title", "pattern", "explanation"],
    optional: ["meaning", ...common],
  },
  kanji: {
    required: ["title", "meaning"],
    optional: ["onyomi", "kunyomi", "stroke_count", "radicals", ...common],
  },
  hanzi: {
    required: ["title", "meaning", "pinyin"],
    optional: ["stroke_count", "simplified", "traditional", ...common],
  },
  phrase: {
    required: ["title", "meaning"],
    optional: ["reading", "context", ...common],
  },
  note: {
    required: ["title", "body"],
    optional: ["meaning", "notes", "format"],
  },
};

export type ImportRow = {
  line: number;
  title: string;
  input?: ValidKnowledgeInput;
  issue?: string;
  duplicate?: boolean;
};

export type ImportRecord = { line: number; cells: string[] };

function delimiterFor(text: string) {
  const counts = { ",": 0, ";": 0, "\t": 0 };
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') i++;
      else quoted = !quoted;
    } else if (!quoted) {
      if (c === "\n" || c === "\r") break;
      if (c === "," || c === ";" || c === "\t") counts[c]++;
    }
  }
  return (Object.keys(counts) as (keyof typeof counts)[]).reduce(
    (best, candidate) => counts[candidate] > counts[best] ? candidate : best,
    "," as keyof typeof counts,
  );
}

// Strict CSV quoting, CRLF, embedded newlines, escaped quotes, and TSV.
function records(source: string): ImportRecord[] {
  if (new TextEncoder().encode(source).length > importByteLimit)
    throw new Error("Tệp quá lớn (tối đa 1 MB).");
  if (source.includes("\0"))
    throw new Error("Tệp có ký tự không hợp lệ. Hãy lưu lại dưới dạng CSV UTF-8.");
  const text = source.replace(/^\uFEFF/, "");
  const delimiter = delimiterFor(text.replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, ""));
  const result: ImportRecord[] = [];
  let cells: string[] = [];
  let cell = "";
  let line = 1;
  let startLine = 1;
  let state: "start" | "plain" | "quoted" | "closed" = "start";
  const pushCell = () => {
    cells.push(cell);
    cell = "";
    state = "start";
  };
  const pushRow = () => {
    pushCell();
    if (cells.some((value) => value.trim())) {
      result.push({ line: startLine, cells });
      if (result.length > importRowLimit + 1)
        throw new Error("Tối đa 200 mục mỗi lần nhập; hãy chia tệp.");
    }
    cells = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const newline = c === "\r" || c === "\n";
    if (state === "quoted") {
      if (c === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i++;
        } else state = "closed";
      } else if (newline) {
        if (c === "\r" && text[i + 1] === "\n") i++;
        cell += "\n";
        line++;
      } else cell += c;
      continue;
    }
    if (c === delimiter) {
      pushCell();
      continue;
    }
    if (newline) {
      pushRow();
      if (c === "\r" && text[i + 1] === "\n") i++;
      line++;
      startLine = line;
      continue;
    }
    if (c === '"' && state === "start") {
      state = "quoted";
      continue;
    }
    if (state === "closed" || c === '"')
      throw new Error("Dấu ngoặc kép không hợp lệ ở dòng " + line + ".");
    state = "plain";
    cell += c;
  }
  if (state === "quoted")
    throw new Error("Thiếu dấu ngoặc kép kết thúc ở dòng " + startLine + ".");
  if (cells.length || cell || (state as string) === "closed") pushRow();
  return result;
}

function toInput(kind: KnowledgeKind, row: Record<string, string>) {
  const value = (name: string) => row[name]?.trim() ?? "";
  const optional = (name: string) => value(name) || undefined;
  const values = (name: string) =>
    value(name) ? value(name).split("|").map((v) => v.trim()).filter(Boolean) : undefined;
  const example = optional("example");
  const translation = optional("example_translation");
  const examples = example ? [{ text: example, translation }] : undefined;
  if (!example && translation) throw new Error("Có bản dịch nhưng thiếu câu ví dụ.");
  const base = { kind, title: value("title"), meaning: value("meaning"), notes: value("notes") };
  const stroke = optional("stroke_count");
  const stroke_count = stroke ? Number(stroke) : undefined;
  switch (kind) {
    case "vocabulary":
      return { ...base, attributes: { reading: optional("reading"), part_of_speech: values("part_of_speech"), examples } };
    case "grammar":
      return { ...base, attributes: { pattern: value("pattern"), explanation: value("explanation"), examples } };
    case "kanji":
      return { ...base, attributes: { onyomi: values("onyomi"), kunyomi: values("kunyomi"), stroke_count, radicals: values("radicals"), examples } };
    case "hanzi":
      return { ...base, attributes: { pinyin: value("pinyin"), stroke_count, simplified: optional("simplified"), traditional: optional("traditional"), examples } };
    case "phrase":
      return { ...base, attributes: { reading: optional("reading"), context: optional("context"), examples } };
    case "note":
      return { ...base, attributes: { body: row.body ?? "", format: optional("format") || "plain" } };
  }
}

export function importTemplate(kind: KnowledgeKind) {
  const { required, optional } = importColumns[kind];
  return "\uFEFF" + [...required, ...optional].join(",") + "\r\n";
}

export function parseImport(source: string, kind: KnowledgeKind): ImportRow[] {
  return parseImportRecords(records(source), kind);
}

export function parseImportRecords(data: ImportRecord[], kind: KnowledgeKind): ImportRow[] {
  if (data.length > importRowLimit + 1) throw new Error("Tối đa 200 mục mỗi lần nhập; hãy chia tệp.");
  const [header, ...rows] = data;
  if (!header) throw new Error("Hãy nhập tiêu đề cột và ít nhất một dòng dữ liệu.");
  const columns = header.cells.map((value) => value.trim().toLowerCase());
  const spec = importColumns[kind];
  const allowed = new Set([...spec.required, ...spec.optional]);
  if (columns.some((column) => !allowed.has(column)) || new Set(columns).size !== columns.length)
    throw new Error("Tên cột không được hỗ trợ hoặc bị lặp. Hãy dùng tệp mẫu đúng loại kiến thức.");
  const missing = spec.required.filter((name) => !columns.includes(name));
  if (missing.length) throw new Error("Thiếu cột bắt buộc: " + missing.join(", ") + ".");
  if (!rows.length) throw new Error("Chưa có dòng dữ liệu dưới tiêu đề cột.");
  const seen = new Map<string, number>();
  return rows.map(({ line, cells }) => {
    const title = cells[columns.indexOf("title")]?.trim() || "";
    if (cells.length !== columns.length)
      return { line, title, issue: "Số ô khác với tiêu đề cột." };
    const row = Object.fromEntries(columns.map((name, index) => [name, cells[index]]));
    try {
      const missingField = spec.required.find((name) => !row[name]?.trim());
      if (missingField) throw new Error("Thiếu dữ liệu: " + missingField + ".");
      const parsed = knowledgeInputSchema.safeParse(toInput(kind, row));
      if (!parsed.success)
        throw new Error("Dữ liệu không hợp lệ: " + (parsed.error.issues[0]?.path.join(".") || "kiến thức") + ".");
      const key = parsed.data.title.normalize("NFKC").trim().replace(/\s+/g, " ").toLowerCase();
      if (seen.has(key))
        return { line, title, duplicate: true, issue: "Trùng dòng " + seen.get(key) + " trong tệp." };
      seen.set(key, line);
      return { line, title, input: parsed.data };
    } catch (error) {
      return { line, title, issue: error instanceof Error ? error.message : "Dữ liệu không hợp lệ." };
    }
  });
}
