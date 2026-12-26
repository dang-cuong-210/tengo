import { describe, expect, it } from "vitest";
import { readFilters } from "./filters";
const id = "11111111-1111-4111-8111-111111111111";
describe("URL library filters", () => {
  it("keeps valid combined CJK search and deduplicates tag IDs", () => {
    expect(
      readFilters(
        new URLSearchParams(
          `q=日本漢字 English&kind=vocabulary&tag=${id}&tag=${id}&collection=${id}&sort=oldest`,
        ),
      ),
    ).toEqual({
      search: "日本漢字 English",
      kind: "vocabulary",
      tagIds: [id],
      collectionId: id,
      missingClassification: undefined,
      sort: "oldest",
      memorized: false,
      favorite: false,
    });
  });
  it("ignores forged kind, sort and relationship IDs", () => {
    expect(
      readFilters(
        new URLSearchParams("kind=bad&sort=bad&tag=bad&collection=bad&missing=forged"),
      ),
    ).toEqual({
      search: "",
      kind: undefined,
      tagIds: [],
      collectionId: undefined,
      missingClassification: undefined,
      sort: "newest",
      memorized: false,
      favorite: false,
    });
  });
  it("preserves each missing classification mode in the URL", () => {
    for (const missing of ["either", "level", "topic", "both"]) {
      const parsed = readFilters(new URLSearchParams({ missing, q: "漢字" }));
      expect(parsed.missingClassification).toBe(missing);
      expect(parsed.search).toBe("漢字");
    }
  });
  it("bounds untrusted query text and tag count", () => {
    const params = new URLSearchParams({
      q: "\0" + "漢".repeat(240),
      sort: "updated",
    });
    for (let n = 0; n < 12; n++)
      params.append(
        "tag",
        `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
      );
    const result = readFilters(params);
    expect(result.search).toHaveLength(200);
    expect(result.tagIds).toHaveLength(10);
    expect(result.sort).toBe("updated");
  });
});
