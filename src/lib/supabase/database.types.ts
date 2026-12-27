// Keep in sync with migrations. Replace with `supabase gen types typescript`
// after connecting the intended development project.
import type { Profile, Settings, Language, Goals } from "../../types/domain.ts";
import type {
  ReviewCard,
  ReviewLog,
  PracticeSession,
  PracticeAnswer,
} from "../../types/practice.ts";
import type {
  KnowledgeItemRow,
  Tag,
  Collection,
  KnowledgeTag,
  CollectionItem,
} from "../../types/knowledge.ts";
export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];
type Timestamps = { created_at: string; updated_at: string };
type Table<T> = {
  Row: { [K in keyof T | keyof Timestamps]: K extends keyof T ? T[K] : string };
  Insert: {
    [K in keyof T | keyof Timestamps]?: K extends keyof T ? T[K] : string;
  };
  Update: {
    [K in keyof T | keyof Timestamps]?: K extends keyof T ? T[K] : string;
  };
  Relationships: [];
};
type LibraryTable<
  Row,
  Required extends keyof Row,
  Generated extends keyof Row = never,
> = {
  Row: { [K in keyof Row]: Row[K] };
  Insert: Pick<Row, Required> & Partial<Omit<Row, Required | Generated>>;
  Update: Partial<
    Omit<
      Row,
      Generated | "id" | "user_id" | "language_id" | "created_at" | "updated_at"
    >
  >;
  Relationships: [];
};
export interface Database {
  public: {
    Tables: {
      review_cards: {
        Row: { [K in keyof ReviewCard]: ReviewCard[K] };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      review_logs: {
        Row: { [K in keyof ReviewLog]: ReviewLog[K] };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      practice_sessions: {
        Row: { [K in keyof PracticeSession]: PracticeSession[K] };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      practice_answers: {
        Row: { [K in keyof PracticeAnswer]: PracticeAnswer[K] };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      profiles: Table<Profile>;
      user_settings: Table<Settings>;
      languages: Table<Language>;
      language_settings: Table<Goals>;
      knowledge_items: LibraryTable<
        KnowledgeItemRow,
        "language_id" | "kind" | "title" | "attributes",
        "normalized_title" | "search_vector"
      >;
      tags: LibraryTable<Tag, "language_id" | "name", "normalized_name">;
      collections: LibraryTable<
        Collection,
        "language_id" | "name",
        "normalized_name"
      >;
      knowledge_tags: LibraryTable<
        KnowledgeTag,
        "language_id" | "knowledge_item_id" | "tag_id"
      >;
      collection_items: LibraryTable<
        CollectionItem,
        "language_id" | "knowledge_item_id" | "collection_id"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      bulk_knowledge_edit: {
        Args: {
          p_language_id: string;
          p_ids: string[];
          p_action: string;
          p_target?: string | null;
        };
        Returns: number;
      };
      practice_command: {
        Args: { p_command: string; p_language_id: string; p_payload: Json };
        Returns: Json;
      };
      statistics_summary: {
        Args: {
          p_language_id: string;
          p_kind: string | null;
          p_topic: string | null;
          p_level: string | null;
          p_page: number;
        };
        Returns: Json;
      };
      practice_queue: {
        Args: { p_language_id: string; p_limit?: number };
        Returns: Json;
      };
      restore_study_history: {
        Args: { p_user_id: string; p_language_id: string; p_document: Json; p_bindings: Json; p_accept_changed: boolean };
        Returns: Json;
      };
      commit_fsrs_review: {
        Args: { p_user_id: string; p_payload: Json };
        Returns: Json;
      };
      find_knowledge_duplicates: {
        Args: {
          p_language_id: string;
          p_kind: string;
          p_title: string;
          p_exclude_id?: string | null;
        };
        Returns: KnowledgeItemRow[];
      };
      initialize_account: { Args: Record<string, never>; Returns: undefined };
      create_language: {
        Args: { p_language: Json; p_goals: Json };
        Returns: string;
      };
      edit_language: {
        Args: { p_id: string; p_language: Json; p_goals: Json };
        Returns: undefined;
      };
      archive_language: {
        Args: { p_id: string; p_archived: boolean };
        Returns: undefined;
      };
      reorder_languages: { Args: { p_ids: string[] }; Returns: undefined };
      complete_onboarding: {
        Args: {
          p_name: string;
          p_languages: Json;
          p_goals: Json;
          p_active_code: string;
          p_timezone: string;
        };
        Returns: undefined;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
}
