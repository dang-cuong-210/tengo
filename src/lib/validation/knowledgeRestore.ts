import { z } from "zod";
import { collectionInputSchema, collectionPositionSchema, knowledgeInputSchema, tagInputSchema, type ValidKnowledgeInput } from "./knowledge";
import { exportByteLimit, exportItemLimit } from "./knowledgeExport";

const date = z.string().max(80).refine(value => /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value)), "Thời gian không hợp lệ.");
const tag = tagInputSchema;
const topic = z.object({name: z.string(), description: z.string(), position: collectionPositionSchema}).strict()
  .transform(value => ({...collectionInputSchema.parse({name:value.name, description:value.description}), position:value.position}));
const record = z.object({
  kind: z.string(), title: z.string(), meaning: z.string(), notes: z.string(), attributes: z.unknown(),
  created_at: date, updated_at: date, memorized_at: date.nullable(), favorite_at: date.nullable(),
  tags: z.array(tag).max(30000), topics: z.array(topic).max(30000),
}).strict();
const envelope = z.object({
  format: z.literal("tengo-knowledge-export"), version: z.literal(1),
  exported_at: date, language: z.object({name:z.string().min(1).max(200),language_code:z.string().min(1).max(80)}).strict(),
  items: z.array(z.unknown()).max(exportItemLimit),
}).strict();
export type RestoreRow = {
  input: ValidKnowledgeInput; memorized_at: string | null; favorite_at: string | null;
  tags: {name:string;color:string|null}[];
  topics: {name:string;description:string;position:number}[];
};
export type RestoreDocument = { language: {name:string;language_code:string}; rows: RestoreRow[] };
export function canonicalName(value:string) {
  return value.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
}
export function restoreKey(kind: string, title: string) {return kind + "\0" + canonicalName(title);}
function containsNul(value:unknown):boolean {
  return typeof value==="string"?value.includes("\0"):
    value!==null&&typeof value==="object"?Object.values(value).some(containsNul):false;
}
function unique<T extends {name:string}>(values:T[]) {
  const found = new Map<string,T>();
  for (const value of values) if (!found.has(canonicalName(value.name))) found.set(canonicalName(value.name),value);
  return [...found.values()];
}
export function parseKnowledgeRestore(text:string, languageCode:string): RestoreDocument {
  if (new TextEncoder().encode(text).length > exportByteLimit) throw new Error("Tệp quá lớn (tối đa 10 MB).");
  let raw:unknown;
  try { raw = JSON.parse(text.replace(/^\uFEFF/,"")); } catch { throw new Error("Tệp JSON không hợp lệ."); }
  const parsed = envelope.safeParse(raw);
  if (!parsed.success) throw new Error("Chỉ hỗ trợ bản sao JSON Tengo phiên bản 1, tối đa 3.000 mục.");
  const doc = parsed.data;
  if (doc.language.language_code.toLowerCase() !== languageCode.toLowerCase())
    throw new Error("Ngôn ngữ trong tệp không khớp không gian hiện tại. Hãy chuyển sang đúng ngôn ngữ.");
  let relations=0;
  const rows:RestoreRow[] = [];
  for (let i=0;i<doc.items.length;i++) {
    try {
      const data = record.parse(doc.items[i]);
      const input = knowledgeInputSchema.parse({kind:data.kind,title:data.title,meaning:data.meaning,notes:data.notes,attributes:data.attributes});
      // PostgreSQL text/JSON cannot contain NUL.
      if (containsNul(input) || data.tags.some(t=>t.name.includes("\0")) || data.topics.some(t=>t.name.includes("\0") || t.description.includes("\0")))
        throw new Error("NUL");
      relations += data.tags.length + data.topics.length;
      if (relations > 30000) throw new Error("Too many relationships");
      rows.push({input, memorized_at:data.memorized_at, favorite_at:data.favorite_at,
        tags:unique(data.tags), topics:unique(data.topics.map(t=>({name:t.name,description:t.description,position:t.position})))});
    } catch {
      throw new Error("Mục " + (i+1) + " không hợp lệ hoặc có quá nhiều liên kết. Chưa có dữ liệu nào được nhập.");
    }
  }
  return {language:doc.language,rows};
}
