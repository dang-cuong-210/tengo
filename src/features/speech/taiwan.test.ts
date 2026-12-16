import { describe, expect, it } from "vitest";
import { locale, matchingVoices, speechLocale } from "./speech";

describe("legacy Chinese workspace voice on iOS", () => {
  it("maps legacy cn to Taiwanese Mandarin while respecting explicit locales", () => {
    expect(locale("cn")).toBe("cn");
    expect(speechLocale("cn")).toBe("zh-TW");
    expect(speechLocale("zh-TW")).toBe("zh-TW");
    expect(speechLocale("zh-Hant")).toBe("zh-TW");
    expect(speechLocale("zh-CN")).toBe("zh-CN");
    expect(speechLocale("zh")).toBe("zh-CN");
  });

  it("selects Taiwan Mandarin but never an unrelated Chinese script", () => {
    const voice = (lang: string): SpeechSynthesisVoice =>
      ({ lang, name: lang, voiceURI: lang, default: false, localService: true }) as SpeechSynthesisVoice;
    expect(matchingVoices("cn", [voice("ja-JP"), voice("zh-CN"), voice("zh-TW")]).map((v) => v.lang))
      .toEqual(["zh-TW"]);
    expect(matchingVoices("cn", [voice("ja-JP"), voice("en-US")])).toEqual([]);
  });
});
