export type Theme = "system" | "light" | "dark";
export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
}
export interface Settings {
  user_id: string;
  theme: Theme;
  interface_language: string;
  timezone: string;
  active_language_id: string | null;
}
export interface Language {
  id: string;
  user_id: string;
  language_code: string;
  name: string;
  native_name: string;
  icon: string | null;
  proficiency_level: string | null;
  sort_order: number;
  is_archived: boolean;
}
export interface Goals {
  language_id: string;
  user_id: string;
  daily_new_items_goal: number;
  daily_review_goal: number;
  daily_study_minutes: number;
  desired_retention: number;
}
export interface Workspace {
  profile: Profile;
  settings: Settings;
  languages: Language[];
  goals: Goals[];
}
