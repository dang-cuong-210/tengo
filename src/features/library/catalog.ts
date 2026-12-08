import {
  BookOpen,
  Layers,
  Languages,
  MessageCircle,
  NotebookPen,
  LibraryBig,
} from "lucide-react";
import type { KnowledgeItem, KnowledgeKind } from "../../types/knowledge";
export const categories = {
  vocabulary: {
    label: "Từ vựng",
    subtitle: "Từng từ, từng thế giới",
    glyph: "言",
    Icon: BookOpen,
    tone: "red",
  },
  grammar: {
    label: "Ngữ pháp",
    subtitle: "Kết nối những ý tưởng",
    glyph: "文",
    Icon: Layers,
    tone: "gold",
  },
  kanji: {
    label: "Kanji",
    subtitle: "Câu chuyện trong nét chữ",
    glyph: "字",
    Icon: Languages,
    tone: "green",
  },
  hanzi: {
    label: "Hán tự",
    subtitle: "Ý nghĩa qua từng nét",
    glyph: "漢",
    Icon: Languages,
    tone: "green",
  },
  phrase: {
    label: "Cụm từ",
    subtitle: "Ngôn ngữ trong cuộc sống",
    glyph: "話",
    Icon: MessageCircle,
    tone: "red",
  },
  note: {
    label: "Ghi chú",
    subtitle: "Giữ lại điều đáng nhớ",
    glyph: "記",
    Icon: NotebookPen,
    tone: "gold",
  },
} as const;
export const allCategory = {
  label: "Tất cả kiến thức",
  Icon: LibraryBig,
  glyph: "学",
};
export function workspaceKinds(
  code: string,
  counts: Record<KnowledgeKind, number>,
): KnowledgeKind[] {
  const primary = code.split("-")[0];
  const usual: KnowledgeKind[] = [
    "vocabulary",
    "grammar",
    ...(primary === "ja"
      ? ["kanji" as const]
      : ["zh", "cmn", "yue"].includes(primary)
        ? ["hanzi" as const]
        : []),
    "phrase",
    "note",
  ];
  return [
    ...usual,
    ...(Object.keys(categories) as KnowledgeKind[]).filter(
      (kind) => !usual.includes(kind) && counts[kind] > 0,
    ),
  ];
}
export function reading(item: KnowledgeItem): string {
  switch (item.kind) {
    case "vocabulary":
    case "phrase":
      return item.attributes.reading ?? "";
    case "hanzi":
      return item.attributes.pinyin;
    case "kanji":
      return [
        ...(item.attributes.onyomi ?? []),
        ...(item.attributes.kunyomi ?? []),
      ].join(" · ");
    case "grammar":
      return item.attributes.pattern;
    default:
      return "";
  }
}
export function meaningPreview(item: KnowledgeItem): string {
  if (item.meaning) return item.meaning;
  if (item.kind === "grammar") return item.attributes.explanation;
  if (item.kind === "note") return item.attributes.body;
  return "";
}
export function formatDate(value: string, timezone: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: timezone,
    }).format(date);
  } catch {
    return new Intl.DateTimeFormat("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone: "UTC",
    }).format(date);
  }
}
