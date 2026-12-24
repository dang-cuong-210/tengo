import { describe, it, expect } from "vitest";
import {
  knowledgeInputSchema,
  type KnowledgeInput,
} from "../../lib/validation/knowledge";
import type { KnowledgeItem } from "../../types/knowledge";
import {
  newEditorDraft,
  validateEditor,
  editorPayload,
  knowledgeWriteError,
} from "./editorModel";
const fixtures: KnowledgeInput[] = [
  {
    kind: "vocabulary",
    title: "木漏れ日",
    meaning: "Nắng qua tán lá",
    notes: "日本 中文 English",
    attributes: {
      reading: "こもれび",
      part_of_speech: ["Danh từ", "複合語"],
      examples: [
        { text: "木漏れ日が美しい。", translation: "Nắng thật đẹp." },
        { text: "静かな森。", translation: "Khu rừng yên tĩnh." },
      ],
    },
  },
  {
    kind: "grammar",
    title: "〜ながら",
    meaning: "Vừa… vừa…",
    attributes: {
      pattern: "Vます + ながら",
      explanation: "Hai hành động đồng thời.",
      examples: [
        { text: "聞きながら学ぶ。", translation: "Vừa nghe vừa học." },
      ],
    },
  },
  {
    kind: "kanji",
    title: "森",
    meaning: "Rừng",
    attributes: {
      onyomi: ["シン"],
      kunyomi: ["もり"],
      radicals: ["木"],
      stroke_count: 12,
      examples: [{ text: "森を歩く。" }],
    },
  },
  {
    kind: "hanzi",
    title: "學",
    meaning: "Học",
    attributes: {
      pinyin: "xué",
      simplified: "学",
      traditional: "學",
      stroke_count: 16,
      examples: [{ text: "学习中文", translation: "Học tiếng Trung" }],
    },
  },
  {
    kind: "phrase",
    title: "Thank you",
    meaning: "Cảm ơn",
    attributes: {
      reading: "thank you",
      context: "Cảm ơn người giúp đỡ.",
      examples: [
        {
          text: "Thank you for your help.",
          translation: "Cảm ơn bạn đã giúp.",
        },
      ],
    },
  },
  {
    kind: "note",
    title: "小さな一歩",
    meaning: "Một bước nhỏ",
    attributes: { body: "  日本語\n中文\n**English**\n", format: "markdown" },
  },
];
function item(input: KnowledgeInput): KnowledgeItem {
  return {
    ...knowledgeInputSchema.parse(input),
    id: "44444444-4444-4444-8444-444444444444",
    user_id: "11111111-1111-4111-8111-111111111111",
    language_id: "22222222-2222-4222-8222-222222222222",
    created_at: "2026-12-08T00:00:00Z",
    updated_at: "2026-12-08T00:00:00Z",
    deleted_at: null,
    memorized_at: null,
      favorite_at: null,
    normalized_title: input.title,
    search_vector: "",
  };
}
describe("Knowledge Editor data contract", () => {
  for (const input of fixtures)
    it(`prefills and round-trips every ${input.kind} field`, () => {
      const record = item(input),
        draft = newEditorDraft(input.kind, record),
        result = validateEditor(draft);
      expect(result.success).toBe(true);
      if (result.success)
        expect(JSON.parse(JSON.stringify(result.data))).toEqual(
          JSON.parse(JSON.stringify(knowledgeInputSchema.parse(input))),
        );
      expect(editorPayload(draft)).not.toHaveProperty("user_id");
      expect(editorPayload(draft)).not.toHaveProperty("language_id");
      expect(editorPayload(draft)).not.toHaveProperty("id");
    });
  for (const input of fixtures)
    it(`reports required ${input.kind} validation in Vietnamese`, () => {
      const result = validateEditor(newEditorDraft(input.kind));
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.issues.some((issue) => issue.field === "title")).toBe(
          true,
        );
        for (const issue of result.issues)
          expect(issue.message).not.toMatch(/Too small|Invalid input|expected/);
      }
    });
  it("keeps examples ordered, removes editor IDs and validates translation-only rows", () => {
    const draft = newEditorDraft("vocabulary", item(fixtures[0]));
    draft.examples[0].text = "A";
    draft.examples[1].text = "B";
    const parsed = validateEditor(draft);
    expect(parsed.success).toBe(true);
    if (parsed.success && "examples" in parsed.data.attributes) {
      expect(parsed.data.attributes.examples?.map((x) => x.text)).toEqual([
        "A",
        "B",
      ]);
      expect(parsed.data.attributes.examples?.[0]).not.toHaveProperty("id");
    }
    draft.examples = [
      { id: "local", text: "", translation: "Chỉ có bản dịch" },
    ];
    const invalid = validateEditor(draft);
    expect(invalid.success).toBe(false);
    if (!invalid.success)
      expect(invalid.issues[0]).toMatchObject({
        field: "examples.0.text",
        message: "Ví dụ 1 — nội dung: Không được để trống.",
      });
  });
  it("splits array values by line without destroying punctuation or emptying optional readings", () => {
    const draft = newEditorDraft("vocabulary", item(fixtures[0]));
    draft.part_of_speech = "Danh từ, trừu tượng\n名詞\n";
    draft.reading = "  ";
    const parsed = validateEditor(draft);
    expect(parsed.success).toBe(true);
    if (parsed.success && parsed.data.kind === "vocabulary") {
      expect(parsed.data.attributes.part_of_speech).toEqual([
        "Danh từ, trừu tượng",
        "名詞",
      ]);
      expect(parsed.data.attributes.reading).toBeUndefined();
    }
  });
  it("rejects fractional and invalid stroke counts, arrays beyond schema limits, and oversized JSONB", () => {
    const draft = newEditorDraft("kanji", item(fixtures[2]));
    for (const value of ["0", "65", "3.5", "abc"]) {
      draft.stroke_count = value;
      expect(validateEditor(draft).success).toBe(false);
    }
    draft.stroke_count = "";
    expect(validateEditor(draft).success).toBe(true);
    draft.onyomi = Array.from({ length: 31 }, () => "オン").join("\n");
    const invalid = validateEditor(draft);
    expect(invalid.success).toBe(false);
    if (!invalid.success)
      expect(
        invalid.issues.some(
          (issue) => issue.field === "onyomi" && issue.message.includes("30"),
        ),
      ).toBe(true);
    const note = newEditorDraft("note", item(fixtures[5]));
    note.body = "字".repeat(40000);
    const large = validateEditor(note);
    expect(large.success).toBe(false);
    if (!large.success) expect(large.issues[0].message).toContain("100 KB");
  });
  it("returns safe Vietnamese duplicate, permission and expired-record messages", () => {
    expect(
      knowledgeWriteError({
        code: "knowledge_duplicate",
        message: "private SQL details",
      }),
    ).toContain("đã tồn tại");
    expect(knowledgeWriteError({ code: "23505" })).toContain("đã tồn tại");
    for (const code of ["23503", "23514", "42501"])
      expect(knowledgeWriteError({ code })).toContain("không có quyền");
    expect(knowledgeWriteError({ code: "PGRST116" })).toContain(
      "không còn tồn tại",
    );
    expect(
      knowledgeWriteError({ message: "private SQL details" }),
    ).not.toContain("private SQL");
  });
});
