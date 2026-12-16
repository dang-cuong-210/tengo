import { describe, expect, it } from "vitest";
import { locale, matchingVoices, preferences, savePreferences } from "./speech";

function voice(
  lang: string,
  name = lang,
  localService = true,
): SpeechSynthesisVoice {
  return { lang, name, voiceURI: name, localService, default: false };
}
describe("speech preferences and language matching", () => {
  it("supports workspace language codes without hardcoding languages", () => {
    expect(locale("ja")).toBe("ja");
    expect(locale("zh-hant")).toBe("zh-Hant");
    expect(locale("pt-br")).toBe("pt-BR");
    expect(locale("bad_code")).toBe("");
    expect(
      matchingVoices("pt-br", [
        voice("en-US"),
        voice("pt-PT"),
        voice("pt-BR"),
      ]).map((v) => v.lang),
    ).toEqual(["pt-BR", "pt-PT"]);
  });
  it("prefers compatible script and exact regional voice", () => {
    expect(
      matchingVoices("zh-hant", [
        voice("zh-CN"),
        voice("zh-TW"),
        voice("ja-JP"),
      ]).map((v) => v.lang),
    ).toEqual(["zh-TW"]);
    expect(matchingVoices("ja", [voice("en-US")])).toEqual([]);
  });
  it("persists rates and per-language voices, protects invalid settings", () => {
    localStorage.clear();
    expect(preferences()).toEqual({ rate: 1, voices: {} });
    expect(
      savePreferences({
        rate: 0.75,
        voices: { ja: "Japanese", "zh-Hant": "Taiwan" },
      }),
    ).toBe(true);
    expect(preferences()).toEqual({
      rate: 0.75,
      voices: { ja: "Japanese", "zh-Hant": "Taiwan" },
    });
    localStorage.setItem("tengo.speech.v1", '{"rate":99,"voices":null}');
    expect(preferences()).toEqual({ rate: 1, voices: {} });
    localStorage.clear();
  });
});
