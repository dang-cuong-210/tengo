import { describe, expect, it } from "vitest";
import { prepareContentEdits, replaceDraftValues, changeDraft } from "./bulkContentModel";
import { knowledgeInputSchema } from "../../lib/validation/knowledge";
import type { KnowledgeItem } from "../../types/knowledge";

const meta = { id: "a", user_id: "u", language_id: "l", created_at: "2026-12-26T00:00:00Z",
  updated_at: "2026-12-26T00:00:00Z", deleted_at: null, normalized_title: "猫",
  search_vector: "", memorized_at: null, favorite_at: null };
const cat: KnowledgeItem = { ...meta, ...knowledgeInputSchema.parse({
  kind: "vocabulary", title: "猫", meaning: "con mèo", notes: "old",
  attributes: { reading: "ねこ", part_of_speech: ["danh từ"], examples: [{ text: "猫です", translation: "Là mèo." }] },
}) };
const note: KnowledgeItem = { ...meta, id: "b", ...knowledgeInputSchema.parse({
  kind: "note", title: "Note", meaning: "", notes: "old",
  attributes: { body: "old content", format: "markdown" },
}) };

describe("bulk content drafts", () => {
  it("edits only explicit fields, keeping examples, notes and untouched attributes", () => {
    const drafts = changeDraft({}, cat, "meaning", "mèo");
    const rows = prepareContentEdits([cat, note], drafts);
    expect(rows).toHaveLength(1);
    expect(rows[0].edit?.input).toMatchObject({ meaning: "mèo", notes: cat.notes, attributes: cat.attributes });
    expect(rows[0].edit?.updatedAt).toBe(cat.updated_at);
    expect(rows[0].changes).toEqual([{ field: "meaning", before: "con mèo", after: "mèo" }]);
  });
  it("performs literal case-sensitive replacement in applicable fields only", () => {
    let drafts = replaceDraftValues([cat, note], {}, "notes", "old", "new");
    drafts = replaceDraftValues([cat, note], drafts, "reading", "ねこ", "ネコ");
    const rows = prepareContentEdits([cat, note], drafts);
    expect(rows[0].edit?.input).toMatchObject({ notes: "new", attributes: { reading: "ネコ" } });
    expect(rows[1].edit?.input).toMatchObject({ notes: "new", attributes: { body: "old content", format: "markdown" } });
    expect(prepareContentEdits([cat], replaceDraftValues([cat], {}, "notes", "OLD", "new"))).toEqual([]);
  });
  it("rejects invalid required fields and ignores unedited and inapplicable values", () => {
    expect(prepareContentEdits([cat], changeDraft({}, cat, "meaning", ""))[0].issue).toBeTruthy();
    expect(prepareContentEdits([cat], changeDraft({}, cat, "meaning", cat.meaning))).toEqual([]);
    expect(prepareContentEdits([cat], { a: { body: "not applicable" } })).toEqual([]);
    expect(() => replaceDraftValues([note], {}, "body", "o", "x".repeat(50001))).toThrow();
  });
});
