import type { Page } from "@playwright/test";

export async function speechFixture(page: Page) {
  await page.addInitScript(() => {
    const calls: {
      text: string;
      lang: string;
      rate: number;
      voice: string | undefined;
    }[] = [];
    const voices = [
      {
        name: "Japanese A",
        voiceURI: "ja-a",
        lang: "ja-JP",
        localService: true,
        default: true,
      },
      {
        name: "Japanese B",
        voiceURI: "ja-b",
        lang: "ja-JP",
        localService: true,
        default: false,
      },
      {
        name: "English",
        voiceURI: "en-a",
        lang: "en-US",
        localService: true,
        default: false,
      },
    ];
    class MockUtterance {
      lang = "";
      rate = 1;
      voice?: SpeechSynthesisVoice;
      onend?: () => void;
      onerror?: () => void;
      constructor(public text: string) {}
    }
    let canceled = 0;
    const engine = Object.assign(new EventTarget(), {
      getVoices: () => voices,
      cancel: () => {
        canceled++;
      },
      speak: (utterance: MockUtterance) => {
        calls.push({
          text: utterance.text,
          lang: utterance.lang,
          rate: utterance.rate,
          voice: utterance.voice?.voiceURI,
        });
      },
    });
    Object.defineProperty(window, "speechSynthesis", {
      configurable: true,
      value: engine,
    });
    Object.defineProperty(window, "SpeechSynthesisUtterance", {
      configurable: true,
      value: MockUtterance,
    });
    Object.defineProperty(window, "__speech", {
      value: {
        calls,
        get canceled() {
          return canceled;
        },
      },
    });
  });
}
export async function speechCalls(page: Page) {
  return page.evaluate(
    () =>
      (
        window as unknown as {
          __speech: {
            calls: {
              text: string;
              lang: string;
              rate: number;
              voice: string;
            }[];
          };
        }
      ).__speech.calls,
  );
}
