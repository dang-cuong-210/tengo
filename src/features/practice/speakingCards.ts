import type { KnowledgeItem } from "../../types/knowledge";
import type { SpeakingMode } from "../../services/speaking";

export type SpeakingCard = {
  id: string;
  text: string;
  reading: string;
  meaning: string;
  source: string;
};

export function speakingCards(items: KnowledgeItem[], mode: SpeakingMode): SpeakingCard[] {
  return items.flatMap((item): SpeakingCard[] => {
    if (mode === "words") {
      if (item.kind !== "vocabulary" && item.kind !== "phrase") return [];
      return [{ id: item.id, text: item.title, reading: item.attributes.reading ?? "",
        meaning: item.meaning, source: "" }];
    }
    if (item.kind === "note") return [];
    return (item.attributes.examples ?? []).flatMap((example, index) =>
      example.text.trim() ? [{ id: `${item.id}:${index}`, text: example.text,
        reading: "", meaning: example.translation ?? "", source: item.title }] : []);
  });
}
