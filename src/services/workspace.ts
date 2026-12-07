import { db } from "../lib/supabase/client";
import type { Database } from "../lib/supabase/database.types";
import type { Workspace, Settings, Theme } from "../types/domain";
import {
  displayNameSchema,
  languageSchema,
  goalsSchema,
  type LanguageInput,
  type GoalInput,
} from "../lib/validation/schemas";
type Functions = Database["public"]["Functions"];
async function rpc<N extends keyof Functions>(
  name: N,
  args: Functions[N]["Args"],
) {
  const { data, error } = await db().rpc(name, args);
  if (error) throw error;
  return data;
}
async function currentUserId() {
  const { data, error } = await db().auth.getUser();
  if (error) throw error;
  if (!data.user) throw { code: "session_not_found" };
  return data.user.id;
}
export const workspaceService = {
  async load(): Promise<Workspace> {
    await rpc("initialize_account", {});
    const [p, s, l, g] = await Promise.all([
      db().from("profiles").select("*").single(),
      db().from("user_settings").select("*").single(),
      db()
        .from("languages")
        .select("*")
        .order("sort_order")
        .order("created_at"),
      db().from("language_settings").select("*"),
    ]);
    for (const r of [p, s, l, g]) if (r.error) throw r.error;
    if (!p.data || !s.data || !l.data || !g.data)
      throw new Error("Workspace unavailable");
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (s.data.timezone !== timezone) {
      const { error } = await db()
        .from("user_settings")
        .update({ timezone })
        .eq("user_id", s.data.user_id);
      if (error) throw error;
      s.data.timezone = timezone;
    }
    return {
      profile: p.data,
      settings: s.data,
      languages: l.data,
      goals: g.data,
    };
  },
  add: (language: LanguageInput, goals: GoalInput) =>
    rpc("create_language", {
      p_language: languageSchema.parse(language),
      p_goals: goalsSchema.parse(goals),
    }),
  edit: (id: string, language: LanguageInput, goals: GoalInput) =>
    rpc("edit_language", {
      p_id: id,
      p_language: languageSchema.parse(language),
      p_goals: goalsSchema.parse(goals),
    }),
  archive: (id: string, archived: boolean) =>
    rpc("archive_language", { p_id: id, p_archived: archived }),
  reorder: (ids: string[]) => rpc("reorder_languages", { p_ids: ids }),
  async settings(
    patch: Partial<Pick<Settings, "active_language_id" | "theme" | "timezone">>,
  ) {
    const { error } = await db()
      .from("user_settings")
      .update(patch)
      .eq("user_id", await currentUserId())
      .select("user_id")
      .single();
    if (error) throw error;
  },
  async profile(name: string) {
    const { error } = await db()
      .from("profiles")
      .update({ display_name: displayNameSchema.parse(name) })
      .eq("id", await currentUserId())
      .select("id")
      .single();
    if (error) throw error;
  },
  complete: (
    name: string,
    languages: LanguageInput[],
    goals: GoalInput,
    activeCode: string,
  ) =>
    rpc("complete_onboarding", {
      p_name: displayNameSchema.parse(name),
      p_languages: languages.map((l) => languageSchema.parse(l)),
      p_goals: goalsSchema.parse(goals),
      p_active_code: activeCode,
      p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    }),
  theme: (theme: Theme) => workspaceService.settings({ theme }),
};
