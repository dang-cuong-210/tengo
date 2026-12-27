import type { HistoryKnowledgeRef, StudyHistoryDocument } from "../lib/validation/studyHistoryRestore";
import { historyKnowledgeKey, incompatibleAlgorithms } from "../lib/validation/studyHistoryRestore";
import { restoreRecordLimit, restoreRequestByteLimit } from "../lib/validation/studyHistoryFormat";
import type { RestoreBinding } from "../server/studyHistoryRestore";
import type { KnowledgeItemRow } from "../types/knowledge";
import { libraryScope, result } from "./libraryScope";

type TargetKnowledge = Pick<KnowledgeItemRow,"id"|"user_id"|"language_id"|"kind"|"title"|"normalized_title"|"updated_at"|"deleted_at">;
export type ExistingHistory = {cards:number; logs:number; sessions:number; answers:number};
export type HistoryMatch = {
  item: HistoryKnowledgeRef;
  status: "matched" | "changed" | "renamed" | "missing" | "deleted";
  binding?: RestoreBinding;
};
export function planStudyHistoryRestore(
  doc: StudyHistoryDocument, target: TargetKnowledge[], existing: ExistingHistory,
) {
  const byKey = new Map<string,TargetKnowledge>();
  for (const row of target) {
    if (row.deleted_at) continue;
    const key = historyKnowledgeKey(row);
    if (byKey.has(key)) throw new Error("Thư viện có tiêu đề trùng. Hãy kiểm tra lại.");
    byKey.set(key,row);
  }
  const matches: HistoryMatch[] = doc.knowledge.map(item => {
    const current = byKey.get(historyKnowledgeKey(item));
    if (item.deleted_at) return {item,status:"deleted"};
    if (!current) return {item,status:"missing"};
    if (current.title !== item.title) return {item,status:"renamed"};
    const binding = {knowledge_ref:item.ref,target_id:current.id,target_revision:current.updated_at};
    if (current.updated_at !== item.updated_at) return {item,status:"changed",binding};
    return {item,status:"matched",binding};
  });
  const counts = {
    matched: matches.filter(row => row.status === "matched").length,
    changed: matches.filter(row => row.status === "changed").length,
    renamed: matches.filter(row => row.status === "renamed").length,
    missing: matches.filter(row => row.status === "missing").length,
    deleted: matches.filter(row => row.status === "deleted").length,
  };
  return {
    exportedAt:doc.exported_at, sourceLanguage:doc.language.name,
    file:{knowledge:doc.knowledge.length,cards:doc.cards.length,logs:doc.review_logs.length,
      sessions:doc.sessions.length,answers:doc.answers.length},
    existing, counts, matches, algorithms:incompatibleAlgorithms(doc),
    openSessions:doc.sessions.filter(row=>!row.ended_at).length,
  };
}
export type StudyHistoryRestorePreview = ReturnType<typeof planStudyHistoryRestore>;

export async function previewStudyHistoryRestore(
  workspaceId: string, expectedUserId: string, doc: StudyHistoryDocument,
  shouldContinue: () => boolean,
) {
  const check = () => {
    if (!shouldContinue()) throw new Error("Đã dừng kiểm tra.");
  };
  const changed = () => new Error("Thư viện đã thay đổi trong lúc kiểm tra. Hãy chọn lại tệp.");
  check();
  const {client,userId,languageId} = await libraryScope(workspaceId);
  if (userId !== expectedUserId) throw new Error("Phiên đăng nhập đã thay đổi.");
  check();
  const target: TargetKnowledge[] = [], ids = new Set<string>();
  if (doc.knowledge.length) {
    let expected = -1;
    do {
      check();
      const response = await client.from("knowledge_items")
        .select("id,user_id,language_id,kind,title,normalized_title,updated_at,deleted_at",{count:"exact"})
        .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null)
        .order("id").range(target.length,target.length+199);
      const page = result(response);
      check();
      if (response.count === null || response.count < 0) throw changed();
      if (expected < 0) expected = response.count;
      if (expected > 50000) throw new Error("Thư viện vượt giới hạn 50.000 mục để đối chiếu.");
      if (response.count !== expected || target.length + page.length > expected ||
          (!page.length && target.length < expected)) throw changed();
      for (const row of page) {
        if (row.user_id !== userId || row.language_id !== languageId || row.deleted_at || ids.has(row.id)) throw changed();
        ids.add(row.id);
        target.push(row);
      }
    } while (target.length < expected);
  }
  // Preflight only: never send file contents to the server until explicit confirmation.
  async function count(table: "review_cards"|"review_logs"|"practice_sessions"|"practice_answers") {
    check();
    const response = await client.from(table).select("id",{head:true,count:"exact"})
      .eq("user_id",userId).eq("language_id",languageId);
    if (response.error) throw response.error;
    if (response.count === null) throw changed();
    check();
    return response.count;
  }
  const [cards,logs,sessions,answers] = await Promise.all([
    count("review_cards"),count("review_logs"),count("practice_sessions"),count("practice_answers"),
  ]);
  check();
  const {data,error} = await client.auth.getUser();
  if (error) throw error;
  if (data.user?.id !== userId) throw new Error("Phiên đăng nhập đã thay đổi.");
  check();
  return planStudyHistoryRestore(doc,target,{cards,logs,sessions,answers});
}

function restoreBody(workspaceId:string, doc:StudyHistoryDocument, preview:StudyHistoryRestorePreview, acceptChanged:boolean) {
  return {
    workspace_id:workspaceId,document:doc,
    bindings:preview.matches.flatMap(row=>row.binding?[row.binding]:[]),
    accept_changed:acceptChanged,confirm_unsigned_history:true,
  };
}
export function restoreEligibility(workspaceId:string, doc:StudyHistoryDocument, preview:StudyHistoryRestorePreview) {
  const existing=Object.values(preview.existing).some(count=>count>0);
  const count=Object.values(preview.file).reduce((sum,value)=>sum+value,0);
  const tooMany=count>restoreRecordLimit;
  const missingLinks=preview.matches.some(row=>!row.binding);
  const eligible=!existing&&!tooMany&&!missingLinks&&!preview.algorithms.length&&!preview.openSessions&&
    (preview.file.cards>0||preview.file.sessions>0);
  const tooLarge=eligible&&new TextEncoder().encode(JSON.stringify(restoreBody(workspaceId,doc,preview,false))).byteLength>restoreRequestByteLimit;
  return {eligible:eligible&&!tooLarge,tooMany,tooLarge,existing};
}

export async function commitStudyHistoryRestore(
  workspaceId:string, expectedUserId:string, doc:StudyHistoryDocument, preview:StudyHistoryRestorePreview,
  confirmed:boolean, acceptChanged:boolean,
):Promise<ExistingHistory> {
  if(!confirmed||!restoreEligibility(workspaceId,doc,preview).eligible||(preview.counts.changed>0&&!acceptChanged))
    throw new Error("Chưa đủ điều kiện khôi phục. Hãy kiểm tra lại tệp.");
  const {client,userId,languageId}=await libraryScope(workspaceId);
  if(userId!==expectedUserId)throw new Error("Phiên đăng nhập đã thay đổi.");
  const payload=restoreBody(languageId,doc,preview,acceptChanged);
  const {data,error}=await client.functions.invoke<ExistingHistory>("study-history-restore",{body:payload});
  if(error) {
    const context="context" in error?error.context:null;
    const status=context instanceof Response?context.status:null;
    if(status===409)throw new Error("Lịch sử hoặc kiến thức đã thay đổi. Hãy chọn lại tệp để kiểm tra; không ghi đè dữ liệu.");
    if(status===401||status===403)throw new Error("Không có quyền khôi phục. Hãy đăng nhập lại và kiểm tra không gian học.");
    if(status===413)throw new Error("Yêu cầu vượt giới hạn 1.000 bản ghi hoặc 2 MB.");
    if(status===400)throw new Error("Máy chủ từ chối bản sao không hợp lệ. Giao dịch đã bị hủy.");
    throw new Error("Chưa xác nhận được kết quả. Hãy chọn lại tệp để kiểm tra lịch sử trước khi thử lại.");
  }
  if(!data||data.cards!==preview.file.cards||data.logs!==preview.file.logs||
     data.sessions!==preview.file.sessions||data.answers!==preview.file.answers)
    throw new Error("Chưa xác nhận được kết quả. Hãy chọn lại tệp để kiểm tra lịch sử trước khi thử lại.");
  return data;
}
