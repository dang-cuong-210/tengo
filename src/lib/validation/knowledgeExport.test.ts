import { describe, expect, it } from "vitest";
import type { KnowledgeItem } from "../../types/knowledge";
import { makeKnowledgeCsv, makeKnowledgeJson, exportFilename } from "./knowledgeExport";
const item: KnowledgeItem = {
  id: "item-id", user_id: "owner-id", language_id: "workspace-id", deleted_at: null,
  created_at: "2026-12-01", updated_at: "2026-12-02",
  normalized_title: "語", search_vector: "private-vector",
  memorized_at: "2026-12-03", favorite_at: "2026-12-04",
  kind: "vocabulary", title: "語", meaning: 'chữ, "từ"', notes: "ghi\nchú",
  attributes: {reading: "ご", part_of_speech: ["danh từ", "động từ"], examples: [
    {text: "日本語", translation: "Tiếng Nhật"}, {text: "英語", translation: "Tiếng Anh"},
  ]},
};
describe("knowledge export", () => {
  it("produces UTF-8 Excel-friendly CSV with the import columns, proper quoting and only the first example", () => {
    const csv = makeKnowledgeCsv([item], "vocabulary");
    expect(csv.startsWith("\uFEFFtitle,meaning,reading,part_of_speech,notes,example,example_translation\r\n")).toBe(true);
    expect(csv).toContain('"語","chữ, ""từ""","ご","danh từ|động từ","ghi\nchú","日本語","Tiếng Nhật"');
    expect(csv).not.toContain("英語");
  });
  it("escapes dangerous spreadsheet formulas including fullwidth equals and leading whitespace", () => {
    const csv = makeKnowledgeCsv([{...item, title: "=1+1", meaning: "  ＝1+1", notes: "\tplain"}], "vocabulary");
    expect(csv).toContain(`"'=1+1","'  ＝1+1"`);
    expect(csv).toContain(`"'\tplain"`);
    expect(() => makeKnowledgeCsv([item], "grammar")).toThrow();
  });
  it("retains full JSON content, statuses and metadata without internal identifiers", () => {
    const json = makeKnowledgeJson([item], {
      tags: {[item.id]: [{name: "N2", color: null}]},
      topics: {[item.id]: [{name: "Học", description: "", position: 1}]},
    }, {name: "Tiếng Nhật", language_code: "ja"}, "2026-12-26");
    const parsed = JSON.parse(json);
    expect(parsed.items[0]).toMatchObject({
      attributes: item.attributes, memorized_at: item.memorized_at, favorite_at: item.favorite_at,
      tags: [{name: "N2", color: null}], topics: [{name: "Học", position: 1}],
    });
    for (const hidden of ["item-id", "owner-id", "workspace-id", "private-vector"]) expect(json).not.toContain(hidden);
    expect(exportFilename("ja/..", "all", "json", "2026-12-26")).toBe("tengo-ja----all-2026-12-26.json");
  });
  it("rejects oversized outputs rather than silently truncating", () => {
    expect(() => makeKnowledgeCsv(Array(3001).fill(item), "vocabulary")).toThrow();
    expect(() => makeKnowledgeJson(Array(1200).fill({...item, notes: "語".repeat(5000)}), {tags: {}, topics: {}}, {name: "Japanese", language_code: "ja"}, "2026-12-26")).toThrow();
  });
});
