import { describe, expect, it, vi } from "vitest";
import { sampleHistory } from "../../tests/studyHistorySample";
import { createStudyHistoryRestoreHandler } from "./studyHistoryRestore";
const user="11111111-1111-4111-8111-111111111111", workspace="22222222-2222-4222-8222-222222222222";
const target="33333333-3333-4333-8333-333333333333";
const body=()=>({
  workspace_id:workspace,document:JSON.parse(sampleHistory().file.text),
  bindings:[{knowledge_ref:"k1",target_id:target,target_revision:"2026-12-09T00:00:00Z"}],
  accept_changed:true,confirm_unsigned_history:true,
});
function request(data:unknown, token=true){
  return new Request("http://localhost",{method:"POST",headers:token?{Authorization:"Bearer fixture"}:{},body:JSON.stringify(data)});
}
function fixture(){
  const commit=vi.fn(async()=>({cards:1,logs:1,sessions:1,answers:1}));
  const languageCode=vi.fn(async()=> "ja");
  const authenticate=vi.fn(async()=>({userId:user,repository:{languageCode,commit}}));
  return {commit,languageCode,authenticate,handler:createStudyHistoryRestoreHandler({authenticate})};
}
describe("study history server restore",()=>{
  it("requires authentication and explicit acknowledgement before commit",async()=>{
    const f=fixture();
    expect((await f.handler(request(body(),false))).status).toBe(401);
    expect(f.authenticate).not.toHaveBeenCalled();
    expect((await f.handler(request({...body(),confirm_unsigned_history:false}))).status).toBe(400);
    expect(f.commit).not.toHaveBeenCalled();
  });
  it("validates the destination and full graph before using verified user identity",async()=>{
    const f=fixture();
    const wrong=body();wrong.document.language.code="zh";
    expect((await f.handler(request(wrong))).status).toBe(400);
    const unlinked=body();unlinked.bindings=[];
    expect((await f.handler(request(unlinked))).status).toBe(400);
    expect(f.commit).not.toHaveBeenCalled();
    const valid=body();
    const response=await f.handler(request(valid));
    expect(response.status).toBe(200);
    expect(f.commit).toHaveBeenCalledWith(user,workspace,expect.objectContaining({format:"tengo-study-history-export"}),valid.bindings,true);
    expect(await response.json()).toEqual({cards:1,logs:1,sessions:1,answers:1});
  });
  it("rejects open sessions and returns conflicts without retrying",async()=>{
    const f=fixture(),open=body();
    open.document.sessions[0].ended_at=null;
    expect((await f.handler(request(open))).status).toBe(400);
    expect(f.commit).not.toHaveBeenCalled();
    f.commit.mockRejectedValueOnce({code:"40001"});
    expect((await f.handler(request(body()))).status).toBe(409);
    expect(f.commit).toHaveBeenCalledTimes(1);
  });
  it("caps the streamed request before parsing and commit",async()=>{
    const f=fixture();
    const request=new Request("http://localhost",{method:"POST",headers:{Authorization:"Bearer fixture"},body:"x".repeat(2*1024*1024+1)});
    expect((await f.handler(request)).status).toBe(413);
    expect(f.commit).not.toHaveBeenCalled();
  });
});
