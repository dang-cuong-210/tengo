import { createClient } from "@supabase/supabase-js";
import type { Database } from './database.types';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const configured = Boolean(
  url && key && /^https?:\/\//.test(url) && key.startsWith("sb_publishable_"),
);
const client = configured
  ? createClient<Database>(url, key, {
      auth: {
        flowType: "pkce",
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;
export function db() {
  if (!client) throw new Error("Chưa cấu hình Supabase.");
  return client;
}
