import { z } from "zod";
import {
  incompatibleAlgorithms, parseStudyHistoryRestore, type StudyHistoryDocument,
} from "../lib/validation/studyHistoryRestore.ts";
import { restoreRecordLimit, restoreRequestByteLimit } from "../lib/validation/studyHistoryFormat.ts";

const binding = z.strictObject({
  knowledge_ref: z.string().regex(/^k[1-9][0-9]{0,4}$/),
  target_id: z.uuid(), target_revision: z.iso.datetime({offset:true}),
});
export type RestoreBinding = z.infer<typeof binding>;
const requestSchema = z.strictObject({
  workspace_id:z.uuid(), document:z.unknown(), bindings:z.array(binding).max(restoreRecordLimit),
  accept_changed:z.boolean(), confirm_unsigned_history:z.literal(true),
});
export interface RestoreCounts { cards:number; logs:number; sessions:number; answers:number }
export interface RestoreRepository {
  languageCode(workspaceId:string):Promise<string|null>;
  commit(userId:string, workspaceId:string, doc:StudyHistoryDocument, bindings:RestoreBinding[],
    acceptChanged:boolean):Promise<RestoreCounts>;
}
export interface RestoreDependencies {
  authenticate(token:string):Promise<{userId:string; repository:RestoreRepository}>;
}
const headers={
  "Content-Type":"application/json",
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
  "Cache-Control":"no-store",
};
const errorResponse=(status:number,message:string)=>new Response(JSON.stringify({error:message}),{status,headers});
class InputError extends Error {}
class TooLarge extends Error {}
async function boundedBody(request:Request) {
  if (Number(request.headers.get("content-length"))>restoreRequestByteLimit) throw new TooLarge();
  if (!request.body) throw new InputError("Thiếu dữ liệu khôi phục.");
  const reader=request.body.getReader(), decoder=new TextDecoder("utf-8",{fatal:true});
  let bytes=0,text="";
  try {
    for (;;) {
      const {done,value}=await reader.read();
      if(done)break;
      bytes+=value.byteLength;
      if(bytes>restoreRequestByteLimit) { await reader.cancel();throw new TooLarge(); }
      text+=decoder.decode(value,{stream:true});
    }
    text+=decoder.decode();
    return text;
  } finally { reader.releaseLock(); }
}
export function createStudyHistoryRestoreHandler(deps:RestoreDependencies) {
  return async (request:Request):Promise<Response>=>{
    if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
    if(request.method!=="POST")return errorResponse(405,"Chỉ hỗ trợ POST.");
    try {
      const token=request.headers.get("authorization")?.match(/^Bearer (.+)$/i)?.[1];
      if(!token)return errorResponse(401,"Vui lòng đăng nhập lại.");
      const {userId,repository}=await deps.authenticate(token);
      const input=requestSchema.parse(JSON.parse(await boundedBody(request)));
      const code=await repository.languageCode(input.workspace_id);
      if(!code)return errorResponse(403,"Không gian học không khả dụng.");
      let doc:StudyHistoryDocument;
      try { doc=parseStudyHistoryRestore(JSON.stringify(input.document),code); }
      catch(cause) { throw new InputError(cause instanceof Error?cause.message:"Tệp không hợp lệ."); }
      const count=doc.knowledge.length+doc.cards.length+doc.sessions.length+doc.answers.length+doc.review_logs.length;
      if(count>restoreRecordLimit)throw new TooLarge();
      if(!doc.cards.length&&!doc.sessions.length)throw new InputError("Không có lịch sử học để khôi phục.");
      if(doc.knowledge.some(row=>row.deleted_at))throw new InputError("Bản sao chứa kiến thức đã xóa.");
      if(doc.sessions.some(row=>!row.ended_at))throw new InputError("Bản sao còn phiên chưa kết thúc.");
      if(incompatibleAlgorithms(doc).length)throw new InputError("Phiên bản FSRS chưa được hỗ trợ.");
      const refs=new Set(input.bindings.map(row=>row.knowledge_ref));
      if(refs.size!==doc.knowledge.length||input.bindings.length!==refs.size||
          new Set(input.bindings.map(row=>row.target_id)).size!==refs.size||
          doc.knowledge.some(row=>!refs.has(row.ref)))
        throw new InputError("Thiếu liên kết kiến thức hoặc liên kết bị trùng.");
      const result=await repository.commit(userId,input.workspace_id,doc,input.bindings,input.accept_changed);
      return new Response(JSON.stringify(result),{headers});
    } catch(cause) {
      if(cause instanceof TooLarge)return errorResponse(413,"Bản khôi phục vượt 1.000 bản ghi hoặc 2 MB.");
      if(cause instanceof InputError)return errorResponse(400,cause.message);
      if(cause instanceof z.ZodError||cause instanceof SyntaxError||cause instanceof TypeError)
        return errorResponse(400,"Yêu cầu khôi phục không hợp lệ.");
      const code=cause&&typeof cause==="object"&&"code" in cause?cause.code:null;
      if(code==="unauthorized")return errorResponse(401,"Vui lòng đăng nhập lại.");
      if(code==="42501")return errorResponse(403,"Không có quyền khôi phục vào không gian học này.");
      if(code==="40001"||code==="23505")return errorResponse(409,"Không gian hoặc kiến thức đã thay đổi. Hãy kiểm tra lại; chưa ghi đè lịch sử.");
      if(code==="22023"||code==="23514"||code==="23503"||code==="23502"||
         code==="22P02"||code==="22007"||code==="22008")return errorResponse(400,"Dữ liệu khôi phục không hợp lệ; giao dịch bị hủy.");
      return errorResponse(500,"Chưa xác nhận được khôi phục. Hãy kiểm tra lại lịch sử trước khi thử lại.");
    }
  };
}
