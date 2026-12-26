import { describe, expect, it } from "vitest";
import { readExcelWorkbook } from "./xlsxImport";
import { parseImportRecords, parseImport } from "./knowledgeImport";
import { storedWorkbook, inlineWorkbook } from "../../../tests/fixtures/xlsxWorkbooks";

const decode = (value: string) => Uint8Array.from(Buffer.from(value, "base64")).buffer;

describe("Excel import", () => {
  it("reads a real shared-string workbook, visible sheet names, sparse rows and multiline content", async () => {
    const book = await readExcelWorkbook(decode(storedWorkbook));
    expect(book.sheets.map(s => s.name)).toEqual(["Từ vựng", "Hanzi", "Công thức"]);
    const { records, csv } = await book.readSheet(book.sheets[0].id);
    expect(records.map(row => row.line)).toEqual([1, 2, 5, 6]);
    const rows = parseImportRecords(records, "vocabulary");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ line: 2, input: { title: "猫", notes: "dòng 1\ndòng 2", attributes: { reading: "ねこ" } } });
    expect(rows[1]).toMatchObject({ line: 5, input: { title: "犬", meaning: "chó" } });
    expect(parseImport(csv, "vocabulary").map(row => row.input)).toEqual(rows.map(row => row.input));
    const hanzi = await book.readSheet(book.sheets[1].id);
    expect(parseImportRecords(hanzi.records, "hanzi")[0].input).toMatchObject({
      title: "学", attributes: { pinyin: "xué", stroke_count: 8 },
    });
  });
  it("supports real inline-string worksheets and rejects formula cells", async () => {
    const inline = await readExcelWorkbook(decode(inlineWorkbook));
    const data = await inline.readSheet(inline.sheets[0].id);
    expect(parseImportRecords(data.records, "vocabulary")[0].input).toMatchObject({ title: "語", meaning: "từ, tiếng" });
    const book = await readExcelWorkbook(decode(storedWorkbook));
    await expect(book.readSheet(book.sheets[2].id)).rejects.toThrow("công thức");
    await expect(book.readSheet("missing")).rejects.toThrow("không tồn tại");
  });
  it("rejects malformed archives, oversized files and suspicious inflated XML sizes", async () => {
    await expect(readExcelWorkbook(new ArrayBuffer(20))).rejects.toThrow();
    await expect(readExcelWorkbook(new ArrayBuffer(1024 * 1024 + 1))).rejects.toThrow("1 MB");
    const bytes = decode(storedWorkbook);
    const view = new DataView(bytes);
    const end = bytes.byteLength - 22;
    let pos = view.getUint32(end + 16, true);
    const entries = view.getUint16(end + 10, true);
    for (let i = 0; i < entries; i++) {
      const len = view.getUint16(pos + 28, true);
      const name = new TextDecoder().decode(new Uint8Array(bytes, pos + 46, len));
      if (name === "xl/workbook.xml") {
        view.setUint32(pos + 24, 5 * 1024 * 1024, true);
        break;
      }
      pos += 46 + len + view.getUint16(pos + 30, true) + view.getUint16(pos + 32, true);
    }
    await expect(readExcelWorkbook(bytes)).rejects.toThrow("quá lớn");
  });
});
