// Preferences belong to this browser because voice identifiers vary by device.
const storageKey = "tengo.speech.v1";
export type SpeechPreferences = {
  rate: number;
  voices: Record<string, string>;
};
export const rates = [0.5, 0.75, 1, 1.25, 1.5];
let volatile: SpeechPreferences | undefined;

export function locale(code: string): string {
  try {
    const trimmed = code.trim();
    // Accept common OS locale spellings (zh_CN, zh_Hans), not arbitrary
    // underscore-separated identifiers.
    const normalized =
      /^[a-z]{2,3}_(?:[a-z]{2}|[0-9]{3}|Hans|Hant)(?:_(?:[a-z]{2}|[0-9]{3}))?$/i.test(
        trimmed,
      )
        ? trimmed.replace(/_/g, "-")
        : trimmed;
    return Intl.getCanonicalLocales(normalized)[0] ?? "";
  } catch {
    return "";
  }
}

// WebKit can omit downloaded voices. Ask the engine itself for Mandarin
// when no compatible voice is exposed; preserve explicit scripts/regions.
export function speechLocale(code: string): string {
  const canonical = locale(code);
  if (!canonical) return "";
  const lang = canonical.replace(/^cmn(?=-|$)/, "zh");
  if (lang === "zh" || lang === "zh-Hans") return "zh-CN";
  if (lang === "zh-Hant") return "zh-TW";
  return lang;
}

export function matchingVoices(code: string, voices: SpeechSynthesisVoice[]) {
  try {
    const requested = new Intl.Locale(speechLocale(code));
    const expanded = requested.maximize();
    return voices
      .filter((voice) => {
        try {
          const actual = new Intl.Locale(speechLocale(voice.lang));
          return (
            actual.language === requested.language &&
            (!(requested.script || requested.region) ||
              actual.maximize().script === expanded.script)
          );
        } catch {
          return false;
        }
      })
      .sort((a, b) => {
        const rank = (v: SpeechSynthesisVoice) =>
          Number(speechLocale(v.lang) === speechLocale(code)) * 8 +
          Number(
            new Intl.Locale(speechLocale(v.lang)).maximize().region ===
              expanded.region,
          ) *
            4 +
          Number(v.localService) * 2 +
          Number(v.default);
        return rank(b) - rank(a);
      });
  } catch {
    return [];
  }
}

export function preferences(): SpeechPreferences {
  if (volatile) return volatile;
  try {
    const value = JSON.parse(localStorage.getItem(storageKey) ?? "{}");
    return {
      rate: rates.includes(value.rate) ? value.rate : 1,
      voices:
        value.voices &&
        typeof value.voices === "object" &&
        !Array.isArray(value.voices)
          ? value.voices
          : {},
    };
  } catch {
    return { rate: 1, voices: {} };
  }
}

export function savePreferences(value: SpeechPreferences): boolean {
  try {
    localStorage.setItem(storageKey, JSON.stringify(value));
    volatile = undefined;
    return true;
  } catch {
    volatile = value;
    return false;
  }
}

export function synthesizer(): SpeechSynthesis | undefined {
  return typeof window !== "undefined" &&
    typeof window.SpeechSynthesisUtterance === "function"
    ? window.speechSynthesis
    : undefined;
}
