// Keep in sync with migrations. Replace with `supabase gen types typescript`
// after connecting the intended development project.
import type { Profile, Settings, Language, Goals } from "../../types/domain";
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
export interface Database {
  public: {
    Tables: {
      profiles: Table<Profile>;
      user_settings: Table<Settings>;
      languages: Table<Language>;
      language_settings: Table<Goals>;
    };
    Views: Record<string, never>;
    Functions: {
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
