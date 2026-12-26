import { describe, expect, it } from "vitest";
import { importTemplate, parseImport, importColumns } from "./knowledgeImport";
import { knowledgeKinds } from "./knowledge";

describe("knowledge import parser", () => {
  it("reads quoted CSV, BOM, escaped quotes and CRLF, including multiline values", () => {
    const rows = parseImport('\uFEFFtitle,meaning,reading,notes\r\n語,"từ, tiếng","ご","Câu ""mẫu""\r\ndòng hai"\r\n猫,mèo,ねこ,\r\n', "vocabulary");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ line: 2, input: { title: "語", meaning: "từ, tiếng", notes: 'Câu "mẫu"\ndòng hai', attributes: { reading: "ご" } } });
    expect(rows[1]).toMatchObject({ line: 4, title: "猫" });
  });
  it("supports pasted TSV and regional semicolon CSV", () => {
    expect(parseImport("title\tmeaning\tpart_of_speech\n食べる\tăn\tđộng từ|verb", "vocabulary")[0].input).toMatchObject({ attributes: { part_of_speech: ["động từ", "verb"] } });
    expect(parseImport("title;meaning;reading\n猫;mèo;ねこ", "vocabulary")[0].input).toMatchObject({ title: "猫" });
  });
  it("marks local duplicates and malformed records without accepting missing required text", () => {
    const rows = parseImport("title,meaning\nＮ５,cấp độ\nn5,duplicate\n猫,\n犬,good,extra\n本,sách", "vocabulary");
    expect(rows.map(row => !!row.input)).toEqual([true, false, false, false, true]);
    expect(rows[1]).toMatchObject({ duplicate: true, issue: expect.stringContaining("2") });
    expect(rows[2].issue).toContain("meaning");
  });
  it("supports each of the six kinds using the same validation as the editor", () => {
    expect(parseImport("title,pattern,explanation\n次第,Vます,ngay khi", "grammar")[0].input).toMatchObject({ kind: "grammar" });
    expect(parseImport("title,meaning,onyomi,stroke_count\n学,học,ガク,8", "kanji")[0].input).toMatchObject({ attributes: { onyomi: ["ガク"], stroke_count: 8 } });
    expect(parseImport("title,meaning,pinyin\n学,học,xué", "hanzi")[0].input).toMatchObject({ attributes: { pinyin: "xué" } });
    expect(parseImport("title,meaning,context\nありがとう,cảm ơn,hội thoại", "phrase")[0].input).toMatchObject({ kind: "phrase" });
    expect(parseImport('title,body,format\nGhi chú,"dòng 1\ndòng 2",markdown', "note")[0].input).toMatchObject({ attributes: { body: "dòng 1\ndòng 2", format: "markdown" } });
    expect(parseImport("title,meaning,stroke_count\n学,học,65", "kanji")[0].input).toBeUndefined();
    for (const kind of knowledgeKinds) {
      expect(importTemplate(kind)).toContain(importColumns[kind].required.join(","));
    }
  });
  it("rejects bad headers, bad quoting, header-only data and over-limit uploads", () => {
    for (const value of ["title,unknown\n猫,mèo", "title,meaning,meaning\n猫,mèo,mèo", "title\n猫", 'title,meaning\n猫,"mèo', 'title,meaning\n猫,me"o', "title,meaning\n"]) {
      expect(() => parseImport(value, "vocabulary")).toThrow();
    }
    expect(() => parseImport("title,meaning\n" + Array.from({ length: 201 }, (_, i) => i + ",meaning").join("\n"), "vocabulary")).toThrow("200");
    expect(() => parseImport("title,meaning\n猫," + "a".repeat(1024 * 1024), "vocabulary")).toThrow("1 MB");
  });
});
