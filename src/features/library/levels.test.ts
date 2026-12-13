import { test, expect } from "vitest";
import { levelLabel, levelName } from "./levels";
test("existing and custom level tags", () => {
  for (const [input, label] of [
    ["ｎ５", "N5"],
    ["hsk 9", "HSK9"],
    ["a2", "A2"],
    ["Level: Sơ cấp", "Sơ cấp"],
    ["入門", "入門"],
  ])
    expect(levelLabel(levelName(input))).toBe(label);
  for (const name of ["旅行", "N6", "HSK10", "Level: "])
    expect(levelLabel(name)).toBeNull();
  expect(levelName(" Level: ")).toBe("");
  expect(levelName("Level: Level: test")).toBe("");
});
