import { describe, expect, it } from "vitest";
import { sampleHistory } from "../../../tests/studyHistorySample";
import { parseStudyHistoryRestore, incompatibleAlgorithms } from "./studyHistoryRestore";

describe("study history restore validation",()=>{
  it("reads a genuine v1 export without altering FSRS snapshots or identifiers",()=>{
    const {file}=sampleHistory();
    const doc=parseStudyHistoryRestore(file.text,"ja");
    expect(doc.cards[0]).toMatchObject({ref:"c1",knowledge_ref:"k1",stability:2,revision:1});
    expect(doc.review_logs[0].before_state).toMatchObject({state:0,revision:0,stability:0});
    expect(doc.review_logs[0].after_state).toMatchObject({state:2,revision:1,stability:2});
    expect(doc.answers[0]).toMatchObject({card_ref:"c1",session_ref:"s1",knowledge_ref:"k1"});
    expect(incompatibleAlgorithms(doc)).toEqual([]);
  });
  it("rejects the wrong format, unsupported version, and a different language",()=>{
    const file=sampleHistory().file.text;
    expect(()=>parseStudyHistoryRestore('{"format":"other"}',"ja")).toThrow("không phải tệp lịch sử");
    expect(()=>parseStudyHistoryRestore(file.replace('"version": 1','"version": 2'),"ja")).toThrow("Phiên bản sao lưu");
    expect(()=>parseStudyHistoryRestore(file,"zh")).toThrow("ngôn ngữ khác");
  });
  it("rejects inconsistent graph, duplicate review, impossible schedule, or altered totals",()=>{
    const sample=()=>JSON.parse(sampleHistory().file.text);
    let raw=sample();raw.knowledge=[];
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("không nhất quán");
    raw=sample();raw.review_logs.push({...raw.review_logs[0],ref:"r2"});
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("không nhất quán");
    raw=sample();raw.sessions[0].answer_count=2;
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("không nhất quán");
    raw=sample();raw.cards[0].stability=-1;
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("thông số FSRS");
    raw=sample();raw.review_logs[0].after_state.revision=9;
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("không nhất quán");
    raw=sample();raw.cards[0].user_id="injected";
    expect(()=>parseStudyHistoryRestore(JSON.stringify(raw),"ja")).toThrow("Cấu trúc");
  });
  it("reports historical algorithms separately instead of silently converting them",()=>{
    const raw=JSON.parse(sampleHistory().file.text);
    raw.cards[0].algorithm_version="older";
    expect(incompatibleAlgorithms(parseStudyHistoryRestore(JSON.stringify(raw),"ja"))).toEqual(["older"]);
  });
});
