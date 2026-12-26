import { z } from "zod";

export const knowledgeKinds = [
  "vocabulary",
  "grammar",
  "kanji",
  "hanzi",
  "phrase",
  "note",
] as const;
export const knowledgeKindSchema = z.enum(knowledgeKinds);
export const libraryIdSchema = z.uuid();
export const libraryIdsSchema = z.array(libraryIdSchema).max(100);
const text = (max: number) => z.string().trim().min(1).max(max);
// Bound canonical UTF-8 size as well as display length, so expanding NFKC
// characters cannot exceed PostgreSQL's B-tree index entry size.
const indexedText = (max: number) =>
  text(max).refine(
    (value) =>
      new TextEncoder().encode(value.normalize("NFKC").toLowerCase()).length <=
      1800,
    "Tiêu đề hoặc tên sau chuẩn hóa quá dài.",
  );
const strings = (maxItems: number, maxLength: number) =>
  z.array(text(maxLength)).max(maxItems).optional();
const examples = z
  .array(
    z
      .object({
        text: text(2000),
        translation: z.string().max(2000).optional(),
      })
      .strict(),
  )
  .max(20)
  .optional();
// Match the Han blocks enforced by the migration, including supplementary Han.
const han = text(2).regex(
  /^[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u{20000}-\u{323af}]$/u,
  "Vui lòng nhập đúng một chữ Hán.",
);
const strokeCount = z.number().int().min(1).max(64).optional();
const base = {
  title: indexedText(300),
  meaning: z.string().max(10000).default(""),
  notes: z.string().max(20000).default(""),
};
const meaning = text(10000);
export const vocabularySchema = z
  .object({
    ...base,
    kind: z.literal("vocabulary"),
    meaning,
    attributes: z
      .object({
        reading: text(200).optional(),
        part_of_speech: strings(20, 80),
        examples,
      })
      .strict(),
  })
  .strict();
export const grammarSchema = z
  .object({
    ...base,
    kind: z.literal("grammar"),
    attributes: z
      .object({ pattern: text(500), explanation: text(10000), examples })
      .strict(),
  })
  .strict();
export const kanjiSchema = z
  .object({
    ...base,
    kind: z.literal("kanji"),
    title: han,
    meaning,
    attributes: z
      .object({
        onyomi: strings(30, 100),
        kunyomi: strings(30, 100),
        stroke_count: strokeCount,
        radicals: strings(20, 80),
        examples,
      })
      .strict(),
  })
  .strict();
export const hanziSchema = z
  .object({
    ...base,
    kind: z.literal("hanzi"),
    title: han,
    meaning,
    attributes: z
      .object({
        pinyin: text(200),
        stroke_count: strokeCount,
        simplified: han.optional(),
        traditional: han.optional(),
        examples,
      })
      .strict(),
  })
  .strict();
export const phraseSchema = z
  .object({
    ...base,
    kind: z.literal("phrase"),
    meaning,
    attributes: z
      .object({
        reading: text(200).optional(),
        context: text(2000).optional(),
        examples,
      })
      .strict(),
  })
  .strict();
export const noteSchema = z
  .object({
    ...base,
    kind: z.literal("note"),
    attributes: z
      .object({
        body: z
          .string()
          .min(1)
          .max(50000)
          .refine(
            (value) => value.trim().length > 0,
            "Nội dung ghi chú không được để trống.",
          ),
        format: z.enum(["plain", "markdown"]).optional(),
      })
      .strict(),
  })
  .strict();
export const knowledgeInputSchema = z
  .discriminatedUnion("kind", [
    vocabularySchema,
    grammarSchema,
    kanjiSchema,
    hanziSchema,
    phraseSchema,
    noteSchema,
  ])
  .refine(
    (value) =>
      new TextEncoder().encode(JSON.stringify(value.attributes, null, 1))
        .length <= 100000,
    {
      message: "Thuộc tính kiến thức vượt quá giới hạn 100 KB.",
      path: ["attributes"],
    },
  );
export type KnowledgeInput = z.input<typeof knowledgeInputSchema>;
export type ValidKnowledgeInput = z.output<typeof knowledgeInputSchema>;
export const tagInputSchema = z
  .object({
    name: indexedText(80),
    color: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .nullable()
      .default(null),
  })
  .strict();
export type TagInput = z.input<typeof tagInputSchema>;
export const collectionInputSchema = z
  .object({
    name: indexedText(120),
    description: z.string().max(2000).default(""),
    sort_order: z.number().int().min(0).max(2147483647).default(0),
  })
  .strict();
export type CollectionInput = z.input<typeof collectionInputSchema>;
export const libraryListSchema = z
  .object({
    limit: z.number().int().min(1).max(100).default(50),
    offset: z.number().int().min(0).max(1000000).default(0),
    includeDeleted: z.boolean().default(false),
  })
  .strict();
export const missingClassificationSchema = z.enum(["either", "level", "topic", "both"]);
export const knowledgeListSchema = libraryListSchema.extend({
  kind: knowledgeKindSchema.optional(),
  search: z
    .string()
    .trim()
    .max(200)
    .refine((value) => !value.includes("\0"), "Từ khóa tìm kiếm không hợp lệ.")
    .optional(),
  searchMode: z.enum(["fulltext", "contains"]).default("fulltext"),
  sortBy: z.enum(["created_at", "updated_at"]).default("updated_at"),
  ascending: z.boolean().default(false),
  tagIds: z.array(libraryIdSchema).max(10).default([]),
  collectionId: libraryIdSchema.optional(),
  missingClassification: missingClassificationSchema.optional(),
  memorized: z.boolean().default(false),
  includeMemorized: z.boolean().default(false),
  favorite: z.boolean().default(false),
});
export type KnowledgeListOptions = z.input<typeof knowledgeListSchema>;
export type LibraryListOptions = z.input<typeof libraryListSchema>;
export const duplicateInputSchema = z
  .object({
    kind: knowledgeKindSchema,
    title: indexedText(300),
    excludeId: libraryIdSchema.optional(),
  })
  .strict();
export type DuplicateInput = z.input<typeof duplicateInputSchema>;
export const collectionPositionSchema = z.number().int().min(0).max(2147483647);
