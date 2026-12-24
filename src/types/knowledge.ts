import type { Json } from "../lib/supabase/database.types.ts";
import type { ValidKnowledgeInput } from "../lib/validation/knowledge.ts";
export type KnowledgeKind = ValidKnowledgeInput["kind"];
export interface LibraryRecord {
  id: string;
  user_id: string;
  language_id: string;
  created_at: string;
  updated_at: string;
  deleted_at: string | null;
}
export interface KnowledgeItemRow extends LibraryRecord {
  kind: KnowledgeKind;
  title: string;
  meaning: string;
  notes: string;
  attributes: Json;
  normalized_title: string;
  search_vector: string;
  memorized_at: string | null;
  favorite_at: string | null;
}
export type KnowledgeItem = LibraryRecord &
  ValidKnowledgeInput & { normalized_title: string; search_vector: string; memorized_at: string | null; favorite_at: string | null };
export interface Tag extends LibraryRecord {
  name: string;
  color: string | null;
  normalized_name: string;
}
export interface Collection extends LibraryRecord {
  name: string;
  description: string;
  sort_order: number;
  normalized_name: string;
}
export interface KnowledgeTag extends LibraryRecord {
  knowledge_item_id: string;
  tag_id: string;
}
export interface CollectionItem extends LibraryRecord {
  collection_id: string;
  knowledge_item_id: string;
  position: number;
}
