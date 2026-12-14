// Network fixtures exist only in tests. Production never uses mocked data.
import { type Page } from "@playwright/test";
export const uid = "11111111-1111-4111-8111-111111111111";
export const jaId = "22222222-2222-4222-8222-222222222222";
export const enId = "33333333-3333-4333-8333-333333333333";
export async function fixture(
  page: Page,
  {
    signedIn = true,
    onboarded = true,
    accountId = uid,
  }: { signedIn?: boolean; onboarded?: boolean; accountId?: string } = {},
) {
  const user = {
    id: accountId,
    aud: "authenticated",
    role: "authenticated",
    email: "test@example.test",
    app_metadata: { provider: "email" },
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const jwt = (payload: object) =>
    `${Buffer.from('{"alg":"HS256"}').toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.test-signature`;
  const session = {
    access_token: jwt({
      sub: accountId,
      exp: 4102444800,
      aud: "authenticated",
      role: "authenticated",
    }),
    refresh_token: "test-only-refresh",
    expires_at: 4102444800,
    expires_in: 3600,
    token_type: "bearer",
    user,
  };
  const profile = {
    id: accountId,
    display_name: onboarded ? "Mai" : "",
    avatar_url: null,
  };
  const settings = {
    user_id: accountId,
    active_language_id: onboarded ? jaId : null,
    theme: "system",
    timezone: "UTC",
    interface_language: "vi",
  };
  const languages = onboarded
    ? [
        {
          id: jaId,
          user_id: accountId,
          language_code: "ja",
          name: "Japanese",
          native_name: "日本語",
          icon: null,
          proficiency_level: "N5",
          sort_order: 0,
          is_archived: false,
        },
        {
          id: enId,
          user_id: accountId,
          language_code: "en",
          name: "English",
          native_name: "English",
          icon: null,
          proficiency_level: "A1",
          sort_order: 1,
          is_archived: false,
        },
      ]
    : [];
  const goals = languages.map((l) => ({
    language_id: l.id,
    user_id: accountId,
    daily_new_items_goal: 10,
    daily_review_goal: 20,
    daily_study_minutes: 15,
    desired_retention: 0.9,
  }));
  await page.addInitScript(
    ({ signedIn, session }) => {
      if (signedIn)
        localStorage.setItem("sb-127-auth-token", JSON.stringify(session));
    },
    { signedIn, session },
  );
  await page.route("http://127.0.0.1:54321/**", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    const body = req.postDataJSON() as Record<string, unknown> | null;
    let result: unknown = null;
    if (url.pathname.startsWith("/auth/v1")) {
      if (url.pathname.endsWith("/user")) result = user;
      else if (url.pathname.endsWith("/token")) result = session;
      else if (url.pathname.endsWith("/signup"))
        result = { user, session: null };
      else result = {};
    } else if (url.pathname.includes("/rpc/")) {
      const rpc = url.pathname.split("/").at(-1);
      if (rpc === "statistics_summary") {
        result = {
          account: accountId,
          workspace: body?.p_language_id,
          timezone: settings.timezone,
          today: new Date().toISOString().slice(0, 10),
          total: 0,
          learned: 0,
          due: 0,
          days: {},
          kinds: {},
          history: [],
          sessions: 0,
          ms: 0,
          correct: 0,
          forecast: {},
          distribution: [0, 0, 0, 0],
          memory: [],
        };
      } else if (rpc === "practice_queue") {
        result = {
          server_now: "2026-12-14T00:00:00Z",
          new_remaining: 10,
          review_remaining: 20,
          cards: [],
          needs_refresh: [],
        };
      } else if (rpc === "create_language") {
        const l = body?.p_language as (typeof languages)[number];
        if (languages.some((x) => x.language_code === l.language_code)) {
          await route.fulfill({
            status: 409,
            json: { code: "23505", message: "duplicate" },
          });
          return;
        }
        const id = crypto.randomUUID();
        languages.push({
          ...l,
          id,
          user_id: accountId,
          icon: null,
          sort_order: languages.length,
          is_archived: false,
        });
        goals.push({
          ...(body?.p_goals as (typeof goals)[number]),
          language_id: id,
          user_id: accountId,
        });
        if (!settings.active_language_id) settings.active_language_id = id;
        result = id;
      } else if (rpc === "edit_language") {
        Object.assign(
          languages.find((l) => l.id === body?.p_id)!,
          body?.p_language,
        );
        Object.assign(
          goals.find((g) => g.language_id === body?.p_id)!,
          body?.p_goals,
        );
      } else if (rpc === "archive_language") {
        const l = languages.find((l) => l.id === body?.p_id)!;
        l.is_archived = Boolean(body?.p_archived);
        if (l.is_archived && settings.active_language_id === l.id)
          settings.active_language_id =
            languages.find((x) => !x.is_archived)?.id ?? null;
        else if (!settings.active_language_id && !l.is_archived)
          settings.active_language_id = l.id;
      } else if (rpc === "reorder_languages") {
        (body?.p_ids as string[]).forEach((id, index) => {
          languages.find((l) => l.id === id)!.sort_order = index;
        });
      } else if (rpc === "complete_onboarding") {
        for (const input of body?.p_languages as typeof languages) {
          const id = crypto.randomUUID();
          languages.push({
            ...input,
            id,
            user_id: accountId,
            icon: null,
            sort_order: languages.length,
            is_archived: false,
          });
          goals.push({
            ...(body?.p_goals as (typeof goals)[number]),
            language_id: id,
            user_id: accountId,
          });
        }
        profile.display_name = String(body?.p_name);
        settings.active_language_id =
          languages.find((l) => l.language_code === body?.p_active_code)?.id ??
          null;
      }
    } else {
      const table = url.pathname.split("/").at(-1);
      if (req.method() === "PATCH") {
        if (table === "user_settings") Object.assign(settings, body);
        if (table === "profiles") Object.assign(profile, body);
        result = table === "profiles" ? profile : settings;
      } else
        result =
          table === "profiles"
            ? profile
            : table === "user_settings"
              ? settings
              : table === "languages"
                ? [...languages].sort((a, b) => a.sort_order - b.sort_order)
                : [
                      "review_cards",
                      "practice_sessions",
                      "practice_answers",
                      "knowledge_items",
                      "tags",
                      "knowledge_tags",
                      "collections",
                      "collection_items",
                    ].includes(table ?? "")
                  ? []
                  : goals;
    }
    await route.fulfill({
      status: 200,
      json: result,
      headers: {
        "Content-Range": "*/0",
        "Access-Control-Expose-Headers": "Content-Range",
      },
    });
  });
  return { profile, settings, languages, goals };
}
