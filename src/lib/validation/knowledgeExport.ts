import type { KnowledgeItem, KnowledgeKind } from "../../types/knowledge";
import { importColumns } from "./knowledgeImport";

export const exportItemLimit = 3000;
export const exportByteLimit = 10 * 1024 * 1024;
export type ExportFormat = "csv" | "json";
export type ExportStatus = "all" | "learning" | "remembered" | "favorite" | "favorite_remembered";
export const exportStatuses: Record<ExportStatus, string> = {
  all: "Tất cả",
  learning: "Đang học",
  remembered: "Đã nhớ",
  favorite: "Yêu thích",
  favorite_remembered: "Yêu thích và đã nhớ",
};

export type ExportTag = { name: string; color: string | null };
export type ExportTopic = { name: string; description: string; position: number };
export type ExportRelations = { tags: Record<string, ExportTag[]>; topics: Record<string, ExportTopic[]> };
export type ExportLanguage = { name: string; language_code: string };

export function exportPayload(item: KnowledgeItem) {
  return {
    kind: item.kind, title: item.title, meaning: item.meaning, notes: item.notes,
    attributes: item.attributes, created_at: item.created_at, updated_at: item.updated_at,
    memorized_at: item.memorized_at, favorite_at: item.favorite_at,
  };
}

function verifySize(text: string) {
  if (new TextEncoder().encode(text).byteLength > exportByteLimit)
    throw new Error("Tệp vượt quá 10 MB. Hãy thu hẹp phạm vi xuất.");
  return text;
}

// Quoting alone doesn't stop Excel from interpreting a cell as a formula.
// Escape dangerous leading values (also fullwidth equivalents) for CSV;
// JSON keeps the exact original text without spreadsheet escaping.
function csvCell(value: string) {
  const probe = value.normalize("NFKC");
  const safe = /^[\s\uFEFF]*[=+\-@]/u.test(probe) || /^[\t\r\n]/.test(value) ? "'" + value : value;
  return '"' + safe.replaceAll('"', '""') + '"';
}
function asText(value: unknown) {
  if (Array.isArray(value)) return value.map(String).join("|");
  return value === undefined || value === null ? "" : String(value);
}

export function makeKnowledgeCsv(items: KnowledgeItem[], kind: KnowledgeKind) {
  if (items.length > exportItemLimit) throw new Error("Tối đa 3.000 mục mỗi lần xuất.");
  if (items.some(item => item.kind !== kind)) throw new Error("CSV chỉ hỗ trợ một loại kiến thức mỗi tệp.");
  const spec = importColumns[kind];
  const columns = [...spec.required, ...spec.optional];
  const rows = items.map(item => {
    const attributes = item.attributes as Record<string, unknown>;
    const first = "examples" in item.attributes ? item.attributes.examples?.[0] : undefined;
    const data: Record<string, unknown> = {
      ...attributes, title: item.title, meaning: item.meaning, notes: item.notes,
      example: first?.text, example_translation: first?.translation,
    };
    return columns.map(column => csvCell(asText(data[column]))).join(",");
  });
  return verifySize("\uFEFF" + [columns.join(","), ...rows].join("\r\n") + "\r\n");
}

export function makeKnowledgeJson(
  items: KnowledgeItem[],
  relations: ExportRelations,
  language: ExportLanguage,
  exportedAt: string,
) {
  if (items.length > exportItemLimit) throw new Error("Tối đa 3.000 mục mỗi lần xuất.");
  // Explicitly omit account/workspace/item IDs and server-internal fields.
  const document = {
    format: "tengo-knowledge-export", version: 1, exported_at: exportedAt,
    language: { name: language.name, language_code: language.language_code },
    items: items.map(item => ({
      ...exportPayload(item),
      tags: relations.tags[item.id] ?? [],
      topics: relations.topics[item.id] ?? [],
    })),
  };
  return verifySize(JSON.stringify(document, null, 2) + "\n");
}

export function exportFilename(languageCode: string, kind: KnowledgeKind | "all", format: ExportFormat, date: string) {
  const safeCode = languageCode.replace(/[^a-zA-Z0-9-]/g, "-").slice(0, 40) || "language";
  return "tengo-" + safeCode + "-" + kind + "-" + date.slice(0, 10) + "." + format;
}
