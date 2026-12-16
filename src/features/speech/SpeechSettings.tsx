import { useEffect, useState } from "react";
import type { Language } from "../../types/domain";
import { SpeakButton } from "./SpeakButton";
import {
  locale,
  matchingVoices,
  preferences,
  rates,
  savePreferences,
  synthesizer,
  speechLocale,
  type SpeechPreferences,
} from "./speech";

export function SpeechSettings({
  languages,
  activeId,
}: {
  languages: Language[];
  activeId?: string | null;
}) {
  const api = synthesizer();
  const [voices, setVoices] = useState(() => api?.getVoices() ?? []);
  const [selected, setSelected] = useState("");
  const [settings, setSettings] = useState(preferences);
  const [storageError, setStorageError] = useState(false);
  const enabled = languages.filter((l) => !l.is_archived);
  const language =
    enabled.find((l) => l.id === selected) ??
    enabled.find((l) => l.id === activeId) ??
    enabled[0];
  const code = locale(language?.language_code ?? "");
  const matches = matchingVoices(code, voices);
  const current = settings.voices[code] ?? "";
  useEffect(() => {
    if (!api) return;
    const update = () => setVoices(api.getVoices());
    api.addEventListener("voiceschanged", update);
    window.addEventListener("focus", update);
    document.addEventListener("visibilitychange", update);
    update();
    return () => {
      api.removeEventListener("voiceschanged", update);
      window.removeEventListener("focus", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [api]);
  function save(value: SpeechPreferences) {
    setSettings(value);
    setStorageError(!savePreferences(value));
  }
  return (
    <section className="card stack">
      <h2>Phát âm</h2>
      {!api ? (
        <p className="muted">Trình duyệt này không hỗ trợ Web Speech API.</p>
      ) : (
        <>
          <label>
            Ngôn ngữ phát âm
            <select
              value={language?.id ?? ""}
              onChange={(e) => setSelected(e.target.value)}
              disabled={!language}
            >
              {!language && <option value="">Chưa có ngôn ngữ</option>}
              {enabled.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Giọng đọc
            <select
              value={matches.some((v) => v.voiceURI === current) ? current : ""}
              onChange={(e) =>
                save({
                  ...settings,
                  voices: { ...settings.voices, [code]: e.target.value },
                })
              }
              disabled={!matches.length}
            >
              <option value="">Tự động theo ngôn ngữ</option>
              {matches.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} · {v.lang}
                </option>
              ))}
            </select>
          </label>
          {!matches.length && (
            <p className="muted">
              Trình duyệt chưa liệt kê giọng phù hợp. Tengo vẫn có thể thử giọng
              hệ thống ({speechLocale(code) || "tự động"}).
            </p>
          )}
          <label>
            Tốc độ phát âm
            <select
              value={settings.rate}
              onChange={(e) =>
                save({ ...settings, rate: Number(e.target.value) })
              }
            >
              {rates.map((rate) => (
                <option key={rate} value={rate}>
                  {rate}×
                </option>
              ))}
            </select>
          </label>
          {language && (
            <SpeakButton
              key={language.id}
              text={
                speechLocale(code).startsWith("zh")
                  ? "你好，今天学习中文。"
                  : language.native_name
              }
              languageCode={code}
              label="Nghe thử"
            />
          )}
          {storageError && (
            <p role="alert">Không thể lưu tùy chọn trên thiết bị này.</p>
          )}
        </>
      )}
      <p className="muted">
        Giọng đọc và tốc độ lưu riêng trên trình duyệt. Âm thanh do thiết bị
        hoặc nhà cung cấp giọng đọc của trình duyệt xử lý; Tengo không dùng API
        phát âm trả phí.
      </p>
    </section>
  );
}
