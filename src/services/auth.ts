import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { db } from "../lib/supabase/client";
import { emailSchema, passwordSchema } from "../lib/validation/schemas";
export const authService = {
  session: () => db().auth.getSession(),
  subscribe: (
    callback: (event: AuthChangeEvent, session: Session | null) => void,
  ) => db().auth.onAuthStateChange(callback),
  async login(email: string, password: string) {
    const { error } = await db().auth.signInWithPassword({
      email: emailSchema.parse(email),
      password,
    });
    if (error) throw error;
  },
  async register(email: string, password: string) {
    const { data, error } = await db().auth.signUp({
      email: emailSchema.parse(email),
      password: passwordSchema.parse(password),
      options: { emailRedirectTo: location.origin + "/auth/callback" },
    });
    if (error) throw error;
    return data;
  },
  async forgot(email: string) {
    const { error } = await db().auth.resetPasswordForEmail(
      emailSchema.parse(email),
      { redirectTo: location.origin + "/auth/callback?next=reset-password" },
    );
    if (error) throw error;
  },
  async reset(password: string) {
    const { error } = await db().auth.updateUser({
      password: passwordSchema.parse(password),
    });
    if (error) throw error;
  },
  async logout() {
    const { error } = await db().auth.signOut();
    if (error) throw error;
    sessionStorage.removeItem("tengo-recovery");
  },
  async callback() {
    const params = new URLSearchParams(location.search);
    if (params.has("error"))
      throw { code: params.get("error_code") ?? "auth_callback_failed" };
    const { data, error } = await db().auth.getSession();
    if (error || !data.session) throw error ?? new Error("callback");
    return data.session;
  },
};
