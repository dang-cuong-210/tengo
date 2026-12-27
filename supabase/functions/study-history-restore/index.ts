import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "../../../src/lib/supabase/database.types.ts";
import { createStudyHistoryRestoreHandler, type RestoreCounts } from "../../../src/server/studyHistoryRestore.ts";

const url=Deno.env.get("SUPABASE_URL")!;
const anon=Deno.env.get("SUPABASE_ANON_KEY")!;
const admin=createClient<Database>(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{
  auth:{persistSession:false,autoRefreshToken:false},
});
Deno.serve(createStudyHistoryRestoreHandler({
  async authenticate(token) {
    const user=createClient<Database>(url,anon,{
      global:{headers:{Authorization:`Bearer ${token}`}},auth:{persistSession:false,autoRefreshToken:false},
    });
    const {data,error}=await user.auth.getUser(token);
    if(error||!data.user)throw {code:"unauthorized"};
    const userId=data.user.id;
    return {
      userId,repository:{
        async languageCode(workspaceId) {
          const {data,error}=await user.from("languages").select("language_code").eq("id",workspaceId)
            .eq("user_id",userId).eq("is_archived",false).maybeSingle();
          if(error)throw error;
          return data?.language_code??null;
        },
        async commit(owner,workspaceId,doc,bindings,acceptChanged) {
          if(owner!==userId)throw {code:"42501"};
          const {data,error}=await admin.rpc("restore_study_history",{
            p_user_id:userId,p_language_id:workspaceId,
            p_document:JSON.parse(JSON.stringify(doc)) as Json,
            p_bindings:JSON.parse(JSON.stringify(bindings)) as Json,p_accept_changed:acceptChanged,
          });
          if(error)throw error;
          return data as unknown as RestoreCounts;
        },
      },
    };
  },
}));
