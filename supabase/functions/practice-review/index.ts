import { createClient } from "@supabase/supabase-js";
import {
  createReviewHandler,
  reviewRepository,
} from "../../../src/server/practiceReview.ts";
import type { Database } from "../../../src/lib/supabase/database.types.ts";

// Runtime-managed secrets only. Never VITE_ variables, files or client imports.
const url = Deno.env.get("SUPABASE_URL")!;
const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
const admin = createClient<Database>(
  url,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
  { auth: { persistSession: false, autoRefreshToken: false } },
);
Deno.serve(
  createReviewHandler({
    async authenticate(token) {
      const user = createClient<Database>(url, anon, {
        global: { headers: { Authorization: `Bearer ${token}` } },
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await user.auth.getUser(token);
      if (error || !data.user) throw { code: "unauthorized" };
      return {
        userId: data.user.id,
        repository: reviewRepository(user, admin, data.user.id),
      };
    },
  }),
);
