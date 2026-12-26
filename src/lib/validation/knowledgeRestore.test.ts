import { describe, it, expect } from "vitest";
import { parseKnowledgeRestore, restoreKey } from "./knowledgeRestore";
import { makeKnowledgeJson } from "./knowledgeExport";
import type { KnowledgeItem } from "../../types/knowledge";
const stamp="2026-12-23T00:00:00Z";
const item:KnowledgeItem={kind:"vocabulary",id:"private-id",user_id:"private-user",language_id:"private-workspace",title:"語",meaning:"từ",notes:"ghi chú",attributes:{reading:"ご",examples:[{text:"日本語",translation:"tiếng Nhật"},{text:"英語"}]},created_at:stamp,updated_at:stamp,deleted_at:null,normalized_title:"語",search_vector:"",memorized_at:stamp,favorite_at:stamp};
function exported() {return makeKnowledgeJson([item],{tags:{"private-id":[{name:"N2",color:null}]},topics:{"private-id":[{name:"Học",description:"",position:3}]}},{name:"Japanese",language_code:"ja"},stamp);}
describe("restore Tengo v1 JSON",()=>{
  it("round trips full examples, classification and flags without internal identifiers",()=>{
    const parsed=parseKnowledgeRestore(exported(),"ja");
    expect(parsed.rows[0]).toEqual({input:{kind:"vocabulary",title:"語",meaning:"từ",notes:"ghi chú",attributes:item.attributes},memorized_at:stamp,favorite_at:stamp,tags:[{name:"N2",color:null}],topics:[{name:"Học",description:"",position:3}]});
    expect(JSON.stringify(parsed)).not.toContain("private-");
    expect(restoreKey("vocabulary"," Ａ  B ")).toBe(restoreKey("vocabulary","a b"));
  });
  it("rejects other workspaces, unknown version, malformed rows, IDs and invalid relations before writes",()=>{
    expect(()=>parseKnowledgeRestore(exported(),"zh")).toThrow(/Ngôn ngữ/);
    const raw=JSON.parse(exported());
    expect(()=>parseKnowledgeRestore(JSON.stringify({...raw,version:2}),"ja")).toThrow();
    expect(()=>parseKnowledgeRestore(JSON.stringify({...raw,items:[{...raw.items[0],user_id:"foreign"}]}),"ja")).toThrow(/Mục 1/);
    expect(()=>parseKnowledgeRestore(JSON.stringify({...raw,items:[{...raw.items[0],meaning:""}]}),"ja")).toThrow(/Mục 1/);
    expect(()=>parseKnowledgeRestore(JSON.stringify({...raw,items:[{...raw.items[0],topics:[{name:"Học",description:"",position:-1}]}]}),"ja")).toThrow(/Mục 1/);
    expect(()=>parseKnowledgeRestore(JSON.stringify({...raw,items:[{...raw.items[0],notes:"bad\0"}]}),"ja")).toThrow(/Mục 1/);
    expect(()=>parseKnowledgeRestore("not JSON","ja")).toThrow();
  });
});
