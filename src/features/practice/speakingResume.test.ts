import { describe, expect, it } from "vitest";
import { initialSpeakingProgress, readSpeakingProgress, saveSpeakingProgress, speakingIndex } from "./speakingResume";

const user = "11111111-1111-4111-8111-111111111111";
const otherUser = "44444444-4444-4444-8444-444444444444";
const language = "22222222-2222-4222-8222-222222222222";
const otherLanguage = "33333333-3333-4333-8333-333333333333";
const first = "55555555-5555-4555-8555-555555555555";
const second = "66666666-6666-4666-8666-666666666666";
function memory() {
  const rows = new Map<string, string>();
  return {
    rows,
    getItem: (key: string) => rows.get(key) ?? null,
    setItem: (key: string, value: string) => { rows.set(key, value); },
  };
}
describe("local speaking progress", () => {
  it("restores filters, offset, and card only within the same account and workspace", () => {
    const storage = memory();
    const progress = { ...initialSpeakingProgress(), mode: "examples" as const, favorites: true, level: first,
      offset: 50, index: 1, cardId: second + ":2" };
    expect(saveSpeakingProgress(user, language, progress, storage)).toBe(true);
    expect(readSpeakingProgress(user, language, storage)).toEqual(progress);
    expect(readSpeakingProgress(otherUser, language, storage)).toBeUndefined();
    expect(readSpeakingProgress(user, otherLanguage, storage)).toBeUndefined();
    const raw = [...storage.rows.values()][0];
    storage.rows.set(`tengo.speaking.v1:${otherUser}:${language}`, raw);
    expect(readSpeakingProgress(otherUser, language, storage)).toBeUndefined();
    expect(raw).not.toContain("translation");
    expect(raw).not.toContain("audio");
  });
  it("rejects damaged or unbounded checkpoints and tolerates storage failure", () => {
    const storage = memory();
    const key = `tengo.speaking.v1:${user}:${language}`;
    storage.rows.set(key, "not json");
    expect(readSpeakingProgress(user, language, storage)).toBeUndefined();
    expect(saveSpeakingProgress(user, language, { ...initialSpeakingProgress(), offset: 7 }, storage)).toBe(false);
    expect(saveSpeakingProgress(user, language, { ...initialSpeakingProgress(), index: 1000 }, storage)).toBe(false);
    expect(saveSpeakingProgress(user, language, { ...initialSpeakingProgress(), cardId: first + ":20" }, storage)).toBe(false);
    const blocked = { getItem: () => { throw Error("blocked"); }, setItem: () => { throw Error("blocked"); } };
    expect(readSpeakingProgress(user, language, blocked)).toBeUndefined();
    expect(saveSpeakingProgress(user, language, initialSpeakingProgress(), blocked)).toBe(false);
  });
  it("prefers a stable card ID after reordering and safely falls back after deletion", () => {
    const position = { ...initialSpeakingProgress(), index: 1, cardId: second };
    expect(speakingIndex(position, [second, first])).toBe(0);
    expect(speakingIndex(position, [first])).toBe(0);
    expect(speakingIndex(position, [])).toBe(0);
    expect(speakingIndex({ ...position, cardId: undefined }, [first, second])).toBe(1);
  });
});
