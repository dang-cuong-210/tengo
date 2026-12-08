import { describe, it, expect } from "vitest";
import {
  knowledgeInputSchema,
  tagInputSchema,
  collectionInputSchema,
  knowledgeListSchema,
} from "./knowledge";
const inputs = [
  {
    kind: "vocabulary",
    title: "語",
    meaning: "word",
    attributes: {
      reading: "ご",
      part_of_speech: ["noun"],
      examples: [{ text: "日本語", translation: "Japanese" }],
    },
  },
  {
    kind: "grammar",
    title: "〜たい",
    attributes: { pattern: "stem + たい", explanation: "Desire" },
  },
  {
    kind: "kanji",
    title: "語",
    meaning: "language",
    attributes: { onyomi: ["ゴ"], stroke_count: 14 },
  },
  {
    kind: "hanzi",
    title: "学",
    meaning: "study",
    attributes: { pinyin: "xué", traditional: "學" },
  },
  {
    kind: "phrase",
    title: "Good morning",
    meaning: "Chào buổi sáng",
    attributes: { context: "Greeting" },
  },
  {
    kind: "note",
    title: "Notes",
    attributes: { body: "    indented code\n", format: "markdown" },
  },
];
describe("knowledge discriminated validation", () => {
  it.each(inputs)("accepts valid $kind", (input) =>
    expect(knowledgeInputSchema.safeParse(input).success).toBe(true),
  );
  it.each([
    {
      kind: "vocabulary",
      title: "x",
      meaning: "x",
      attributes: { reading: 1 },
    },
    { kind: "grammar", title: "x", attributes: {} },
    { kind: "kanji", title: "語語", meaning: "x", attributes: {} },
    { kind: "hanzi", title: "学", meaning: "x", attributes: { pinyin: "" } },
    { kind: "phrase", title: "x", meaning: "", attributes: {} },
    { kind: "note", title: "x", attributes: { body: "  " } },
  ])("rejects invalid $kind", (input) =>
    expect(knowledgeInputSchema.safeParse(input).success).toBe(false),
  );
  it("rejects owner/workspace spoofing, unknown attributes, wrong type fields and null JSON", () => {
    for (const patch of [
      { user_id: "spoof" },
      { language_id: "spoof" },
      { attributes: { pinyin: "x" } },
      { attributes: null },
      { attributes: { examples: [{ text: "x", unexpected: true }] } },
    ])
      expect(
        knowledgeInputSchema.safeParse({ ...inputs[0], ...patch }).success,
      ).toBe(false);
  });
  it("preserves note indentation and line endings", () => {
    const note = knowledgeInputSchema.parse(inputs[5]);
    if (note.kind === "note")
      expect(note.attributes.body).toBe("    indented code\n");
  });
  it("accepts supplementary Han but rejects non-Han titles and invalid strokes", () => {
    expect(
      knowledgeInputSchema.safeParse({ ...inputs[2], title: "𠮷" }).success,
    ).toBe(true);
    for (const title of ["A", "あ", "🙂"])
      expect(
        knowledgeInputSchema.safeParse({ ...inputs[2], title }).success,
      ).toBe(false);
    for (const stroke_count of [0, 65, 1.5])
      expect(
        knowledgeInputSchema.safeParse({
          ...inputs[2],
          attributes: { stroke_count },
        }).success,
      ).toBe(false);
  });
  it("bounds combined JSONB bytes, including multibyte note bodies", () => {
    expect(
      knowledgeInputSchema.safeParse({
        ...inputs[5],
        attributes: { body: "語".repeat(40000) },
      }).success,
    ).toBe(false);
    expect(
      knowledgeInputSchema.safeParse({
        ...inputs[5],
        attributes: { body: "x".repeat(50000) },
      }).success,
    ).toBe(true);
  });
  it("bounds canonical UTF-8 keys even when NFKC expands characters", () => {
    const long = "\ufdfa".repeat(100);
    expect(
      knowledgeInputSchema.safeParse({ ...inputs[0], title: long }).success,
    ).toBe(false);
    expect(collectionInputSchema.safeParse({ name: long }).success).toBe(false);
  });
  it("bounds arrays and text, validates categories and pagination", () => {
    expect(
      knowledgeInputSchema.safeParse({
        ...inputs[0],
        attributes: {
          examples: Array.from({ length: 21 }, () => ({ text: "x" })),
        },
      }).success,
    ).toBe(false);
    expect(
      knowledgeInputSchema.safeParse({ ...inputs[0], title: "x".repeat(301) })
        .success,
    ).toBe(false);
    expect(tagInputSchema.safeParse({ name: "x", color: "red" }).success).toBe(
      false,
    );
    expect(
      collectionInputSchema.safeParse({ name: "x", sort_order: -1 }).success,
    ).toBe(false);
    for (const options of [
      { kind: "flashcard" },
      { limit: 101 },
      { offset: -1 },
    ])
      expect(knowledgeListSchema.safeParse(options).success).toBe(false);
  });
});
