import type { Json } from "../lib/supabase/database.types";
import type { RestoreDocument, RestoreRow } from "../lib/validation/knowledgeRestore";
import { canonicalName, restoreKey } from "../lib/validation/knowledgeRestore";
import { libraryScope, result } from "./libraryScope";

type Scope = Awaited<ReturnType<typeof libraryScope>>;
export type RestorePreview = { ready: RestoreRow[]; duplicate: number; total: number };
export type RestorePlan = { entries: {id:string; row:RestoreRow}[] };
function check(allowed:()=>boolean) {
  if (!allowed()) throw new Error("Đã dừng khôi phục.");
}
async function verifiedScope(workspaceId:string, expectedUserId:string, allowed:()=>boolean) {
  check(allowed);
  const scope = await libraryScope(workspaceId);
  if (scope.userId !== expectedUserId) throw new Error("Phiên đăng nhập đã thay đổi.");
  check(allowed);
  return scope;
}
function chunks<T>(values:T[], size=100) {
  const batches:T[][]=[];
  for(let i=0;i<values.length;i+=size) batches.push(values.slice(i,i+size));
  return batches;
}
async function readPages<T>(load:(from:number,to:number)=>PromiseLike<{data:T[]|null;error:unknown}>, allowed:()=>boolean) {
  const rows:T[]=[];
  for(let offset=0;;offset+=100) {
    check(allowed);
    const page=result(await load(offset,offset+99));
    check(allowed);
    rows.push(...page);
    if (rows.length>100000) throw new Error("Phạm vi quá lớn.");
    if(page.length<100)return rows;
  }
}
export async function previewKnowledgeRestore(workspaceId:string, expectedUserId:string, document:RestoreDocument, allowed:()=>boolean) {
  const {client,userId,languageId}=await verifiedScope(workspaceId,expectedUserId,allowed);
  // Read only identities, not all full texts. Database unique constraints remain
  // authoritative for normalization edge cases and concurrent imports.
  const existing=await readPages((from,to)=>client.from("knowledge_items").select("id,kind,normalized_title")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).order("id").range(from,to),allowed);
  const seen=new Set(existing.map(item=>restoreKey(item.kind,item.normalized_title)));
  const ready:RestoreRow[]=[];
  let duplicate=0;
  for(const row of document.rows) {
    const key=restoreKey(row.input.kind,row.input.title);
    if(seen.has(key)) {duplicate++;continue;}
    seen.add(key);ready.push(row);
  }
  return {ready,duplicate,total:document.rows.length};
}
export function planKnowledgeRestore(preview:RestorePreview):RestorePlan {
  return {entries:preview.ready.map(row=>({id:crypto.randomUUID(),row}))};
}

async function metadata(scope:Scope, allowed:()=>boolean) {
  const {client,userId,languageId}=scope;
  const tags=await readPages((from,to)=>client.from("tags").select("id,name,normalized_name")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).order("id").range(from,to),allowed);
  const topics=await readPages((from,to)=>client.from("collections").select("id,name,normalized_name")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).order("id").range(from,to),allowed);
  return {tags:new Map(tags.map(row=>[canonicalName(row.normalized_name),row.id])),
    topics:new Map(topics.map(row=>[canonicalName(row.normalized_name),row.id]))};
}
type Metadata = Awaited<ReturnType<typeof metadata>>;
type Entry = RestorePlan["entries"][number];

async function ensureMetadata(scope:Scope, rows:Entry[], maps:Metadata, allowed:()=>boolean) {
  const {client,userId,languageId}=scope;
  const tagNames=new Map<string,RestoreRow["tags"][number]>(), topicNames=new Map<string,RestoreRow["topics"][number]>();
  for(const {row} of rows) {
    for(const t of row.tags) {const key=canonicalName(t.name); if(!maps.tags.has(key)&&!tagNames.has(key))tagNames.set(key,t);}
    for(const t of row.topics) {const key=canonicalName(t.name); if(!maps.topics.has(key)&&!topicNames.has(key))topicNames.set(key,t);}
  }
  // Existing names are reused; never update their color, position or description.
  for(const batch of chunks([...tagNames.values()],50)) {
    check(allowed);
    const saved=result(await client.from("tags").insert(batch.map(t=>({...t,user_id:userId,language_id:languageId}))).select("id,name,normalized_name"));
    for(const t of saved) maps.tags.set(canonicalName(t.name),t.id);
    if(saved.length!==batch.length)throw new Error("Chưa xác nhận đủ tags.");
  }
  for(const batch of chunks([...topicNames.values()],50)) {
    check(allowed);
    const saved=result(await client.from("collections").insert(batch.map(t=>({name:t.name,description:t.description,user_id:userId,language_id:languageId}))).select("id,name,normalized_name"));
    for(const t of saved)maps.topics.set(canonicalName(t.name),t.id);
    if(saved.length!==batch.length)throw new Error("Chưa xác nhận đủ chủ đề.");
  }
}

async function ensureItems(scope:Scope, rows:Entry[], allowed:()=>boolean) {
  const {client,userId,languageId}=scope;
  const ids=rows.map(entry=>entry.id);
  // Generated IDs are retained only in the current restore session. On retry
  // inspect them before inserting; a lost response won't duplicate items.
  check(allowed);
  const current=result(await client.from("knowledge_items").select("id,kind,title")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).in("id",ids));
  const existing=new Map(current.map(row=>[row.id,row]));
  for(const entry of rows) {
    const previous=existing.get(entry.id);
    if(previous&&(previous.title!==entry.row.input.title||previous.kind!==entry.row.input.kind))
      throw new Error("Mục đã thay đổi trong khi khôi phục.");
  }
  const missing=rows.filter(entry=>!existing.has(entry.id));
  if(!missing.length)return;
  check(allowed);
  const saved=result(await client.from("knowledge_items").insert(missing.map(({id,row})=>({
    ...row.input,attributes:row.input.attributes as Json,id,user_id:userId,language_id:languageId,
    memorized_at:row.memorized_at, favorite_at:row.favorite_at,
  }))).select("id"));
  const savedIds=new Set(saved.map(row=>row.id));
  if(missing.some(row=>!savedIds.has(row.id)))throw new Error("Chưa xác nhận đủ kiến thức.");
}

async function ensureLinks(scope:Scope, rows:Entry[], maps:Metadata, allowed:()=>boolean) {
  const {client,userId,languageId}=scope, ids=rows.map(row=>row.id);
  const tagLinks=await readPages((from,to)=>client.from("knowledge_tags").select("id,knowledge_item_id,tag_id")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).in("knowledge_item_id",ids).order("id").range(from,to),allowed);
  const topicLinks=await readPages((from,to)=>client.from("collection_items").select("id,knowledge_item_id,collection_id")
    .eq("user_id",userId).eq("language_id",languageId).is("deleted_at",null).in("knowledge_item_id",ids).order("id").range(from,to),allowed);
  const tagPairs=new Set(tagLinks.map(row=>row.knowledge_item_id+"|"+row.tag_id));
  const topicPairs=new Set(topicLinks.map(row=>row.knowledge_item_id+"|"+row.collection_id));
  const tags:{knowledge_item_id:string;tag_id:string;user_id:string;language_id:string}[]=[];
  const topics:{knowledge_item_id:string;collection_id:string;position:number;user_id:string;language_id:string}[]=[];
  for(const {id,row} of rows) {
    for(const t of row.tags) {
      const tag_id=maps.tags.get(canonicalName(t.name));
      if(!tag_id)throw new Error("Chưa tìm thấy tag.");
      const key=id+"|"+tag_id;
      if(!tagPairs.has(key)){tagPairs.add(key);tags.push({knowledge_item_id:id,tag_id,user_id:userId,language_id:languageId});}
    }
    for(const t of row.topics) {
      const collection_id=maps.topics.get(canonicalName(t.name));
      if(!collection_id)throw new Error("Chưa tìm thấy chủ đề.");
      const key=id+"|"+collection_id;
      if(!topicPairs.has(key)){topicPairs.add(key);topics.push({knowledge_item_id:id,collection_id,position:t.position,user_id:userId,language_id:languageId});}
    }
  }
  for(const batch of chunks(tags)) {
    check(allowed);
    const {error}=await client.from("knowledge_tags").insert(batch);
    if(error)throw error;
  }
  for(const batch of chunks(topics)) {
    check(allowed);
    const {error}=await client.from("collection_items").insert(batch);
    if(error)throw error;
  }
}
export async function runKnowledgeRestore(workspaceId:string,expectedUserId:string,plan:RestorePlan,
  completed:number,allowed:()=>boolean,progress:(completed:number)=>void) {
  const scope=await verifiedScope(workspaceId,expectedUserId,allowed);
  const maps=await metadata(scope,allowed);
  // Each batch is bounded by 50 items and roughly 768 KB. Cross-table writes
  // are not one transaction: a retry rechecks IDs and relationship pairs.
  for(let start=completed;start<plan.entries.length;) {
    check(allowed);
    let end=start,bytes=0;
    while(end<plan.entries.length&&end-start<50) {
      const size=new TextEncoder().encode(JSON.stringify(plan.entries[end].row)).length;
      if(end>start&&bytes+size>768*1024)break;
      bytes+=size;end++;
    }
    const batch=plan.entries.slice(start,end);
    await ensureMetadata(scope,batch,maps,allowed);
    await ensureItems(scope,batch,allowed);
    await ensureLinks(scope,batch,maps,allowed);
    check(allowed);
    start=end;
    progress(start);
  }
}
