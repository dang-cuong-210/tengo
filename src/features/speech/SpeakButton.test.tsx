import { act, render, screen, fireEvent } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SpeakButton } from "./SpeakButton";
import { SpeechSettings } from "./SpeechSettings";
import type { Language } from "../../types/domain";

class Utterance {
  lang = "";
  rate = 1;
  voice?: SpeechSynthesisVoice;
  onend?: () => void;
  onerror?: (event: { error: string }) => void;
  constructor(public text: string) {}
}
const japanese = {
  lang: "ja-JP",
  name: "Japanese",
  voiceURI: "ja-a",
  localService: true,
  default: true,
};
const chinese = {
  lang: "cmn-CN",
  name: "Mandarin",
  voiceURI: "zh-a",
  localService: true,
  default: false,
};
let available: SpeechSynthesisVoice[];
let speak: ReturnType<typeof vi.fn>;
let cancel: ReturnType<typeof vi.fn>;
let engine: EventTarget;
beforeEach(() => {
  localStorage.clear();
  available = [japanese];
  speak = vi.fn();
  cancel = vi.fn();
  engine = Object.assign(new EventTarget(), {
    getVoices: () => available,
    speak,
    cancel,
  });
  vi.stubGlobal("speechSynthesis", engine);
  vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
});
afterEach(() => vi.unstubAllGlobals());

it("speaks unlisted Mandarin during the original click, without assigning another language's voice", () => {
  render(<SpeakButton text="你好" languageCode="zh" />);
  fireEvent.click(screen.getByRole("button", { name: "Nghe phát âm" }));
  expect(speak).toHaveBeenCalledTimes(1);
  expect(speak.mock.calls[0][0]).toMatchObject({
    text: "你好",
    lang: "zh-CN",
    rate: 1,
  });
  expect(speak.mock.calls[0][0].voice).toBeUndefined();
  expect(cancel).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Dừng phát âm" }));
  expect(cancel).toHaveBeenCalledTimes(1);
});

it("uses an installed Mandarin voice and continues to use Japanese for Japanese cards", () => {
  available = [japanese, chinese];
  render(
    <>
      <SpeakButton text="中文" languageCode="zh" label="Trung" />
      <SpeakButton text="日本語" languageCode="ja" label="Nhật" />
    </>,
  );
  fireEvent.click(screen.getByRole("button", { name: "Trung" }));
  expect(speak.mock.calls[0][0]).toMatchObject({
    lang: "zh-CN",
    voice: chinese,
  });
  fireEvent.click(screen.getByRole("button", { name: "Nhật" }));
  expect(speak.mock.calls[1][0]).toMatchObject({
    lang: "ja-JP",
    voice: japanese,
  });
});

it("reports a real unavailable-language error and allows a retry", () => {
  render(<SpeakButton text="你好" languageCode="zh" />);
  fireEvent.click(screen.getByRole("button", { name: "Nghe phát âm" }));
  act(() => speak.mock.calls[0][0].onerror({ error: "language-unavailable" }));
  expect(screen.getByRole("status")).toHaveTextContent(
    "Thiết bị chưa cung cấp",
  );
  fireEvent.click(screen.getByRole("button", { name: "Nghe phát âm" }));
  expect(speak).toHaveBeenCalledTimes(2);
});

it("Settings offers a real Mandarin sample and refreshes voices when Safari regains focus", () => {
  const language: Language = {
    id: "zh",
    user_id: "user",
    language_code: "zh",
    name: "Tiếng Trung",
    native_name: "中文",
    icon: null,
    proficiency_level: null,
    sort_order: 0,
    is_archived: false,
  };
  render(<SpeechSettings languages={[language]} activeId="zh" />);
  expect(screen.getByText(/Tengo vẫn có thể thử giọng hệ thống/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Nghe thử" }));
  expect(speak.mock.calls[0][0]).toMatchObject({
    text: "你好，今天学习中文。",
    lang: "zh-CN",
  });
  fireEvent.click(screen.getByRole("button", { name: "Dừng phát âm" }));
  available = [japanese, chinese];
  act(() => window.dispatchEvent(new Event("focus")));
  expect(screen.getByRole("option", { name: /Mandarin/ })).toBeVisible();
});
