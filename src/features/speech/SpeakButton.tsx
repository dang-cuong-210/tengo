import { useEffect, useId, useRef, useState } from "react";
import { Volume2, Square } from "lucide-react";
import {
  locale,
  matchingVoices,
  preferences,
  speechLocale,
  synthesizer,
} from "./speech";

// The browser has a single speech queue. A new button cancels the previous
// utterance; stale events cannot reset a newer button.
let active:
  { utterance: SpeechSynthesisUtterance; stop: () => void } | undefined;
export function stopCurrentSpeech() {
  if (!active) return;
  active.stop();
  synthesizer()?.cancel();
}
type Props = {
  text: string;
  languageCode: string;
  label?: string;
  compact?: boolean;
  disabled?: boolean;
};
export function SpeakButton(props: Props) {
  return (
    <SpeechControl
      key={JSON.stringify([props.languageCode, props.text])}
      {...props}
    />
  );
}
function SpeechControl({
  text,
  languageCode,
  label = "Nghe phát âm",
  compact = false,
  disabled = false,
}: Props) {
  const own = useRef<SpeechSynthesisUtterance | undefined>(undefined);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState("");
  const errorId = useId();
  const api = synthesizer();
  const lang = locale(languageCode);
  useEffect(
    () => () => {
      if (active?.utterance === own.current && own.current) {
        active = undefined;
        api?.cancel();
      }
      own.current = undefined;
    },
    [api, text, languageCode],
  );

  function play() {
    if (disabled || !api || !lang || !text.trim()) return;
    setError("");
    const wasPlaying = !!own.current && active?.utterance === own.current;
    // Cancel only an existing queue; avoid a needless cancel before a fresh
    // user-initiated utterance on Safari.
    const hadActive = !!active;
    active?.stop();
    if (hadActive || api.speaking || api.pending) api.cancel();
    if (wasPlaying) return;
    const { rate, voices } = preferences();
    const available = api.getVoices();
    const matches = matchingVoices(lang, available);
    const voice =
      matches.find((v) => v.voiceURI === voices[lang]) ?? matches[0];
    const utterance = new SpeechSynthesisUtterance(text.trim());
    utterance.lang = voice ? speechLocale(voice.lang) : speechLocale(lang);
    utterance.rate = rate;
    if (voice) utterance.voice = voice;
    own.current = utterance;
    const stop = () => {
      if (active?.utterance !== utterance) return;
      active = undefined;
      own.current = undefined;
      setPlaying(false);
    };
    active = { utterance, stop };
    utterance.onend = stop;
    utterance.onerror = (event) => {
      if (active?.utterance !== utterance) return;
      stop();
      if (!["canceled", "interrupted"].includes(event.error))
        setError(
          ["language-unavailable", "voice-unavailable"].includes(event.error)
            ? "Thiết bị chưa cung cấp giọng đọc phù hợp. Hãy thử mở lại Safari hoặc kiểm tra giọng hệ thống."
            : "Không thể phát âm. Hãy kiểm tra giọng đọc trên thiết bị và thử lại.",
        );
    };
    setPlaying(true);
    try {
      // Keep speak in the tap/click handler for Safari/iOS user activation.
      api.speak(utterance);
    } catch {
      stop();
      setError("Không thể phát âm trên thiết bị này.");
    }
  }
  if (!text.trim()) return null;
  return (
    <span className={`speech-control${compact ? " compact" : ""}`}>
      <button
        type="button"
        className="speech-button"
        aria-label={playing ? "Dừng phát âm" : label}
        aria-pressed={playing}
        aria-describedby={error ? errorId : undefined}
        title={
          !api
            ? "Trình duyệt không hỗ trợ phát âm"
            : playing
              ? "Dừng phát âm"
              : label
        }
        disabled={disabled || !api || !lang}
        onClick={play}
      >
        {playing ? (
          <Square size={18} aria-hidden="true" />
        ) : (
          <Volume2 size={18} aria-hidden="true" />
        )}
        {!compact && (playing ? "Dừng phát âm" : label)}
      </button>
      {error && (
        <small id={errorId} className="speech-error" role="status">
          {error}
        </small>
      )}
    </span>
  );
}
