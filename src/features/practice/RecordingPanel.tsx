import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, Square } from "lucide-react";
import { stopCurrentSpeech } from "../speech/SpeakButton";

type Status = "idle" | "requesting" | "recording" | "stopping";
type Recording = { stream: MediaStream; recorder: MediaRecorder; timer?: ReturnType<typeof setTimeout>; chunks: Blob[]; bytes: number };
const maxBytes = 6 * 1024 * 1024;
function release(recording: Recording) {
  clearTimeout(recording.timer);
  recording.recorder.ondataavailable = null;
  recording.recorder.onstop = null;
  recording.recorder.onerror = null;
  try { if (recording.recorder.state !== "inactive") recording.recorder.stop(); } catch { /* already stopped */ }
  recording.stream.getTracks().forEach(track => track.stop());
}

export function RecordingPanel({ onBusyChange }: { onBusyChange: (busy: boolean) => void }) {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const [url, setUrl] = useState("");
  const generation = useRef(0);
  const session = useRef<Recording | null>(null);
  const objectUrl = useRef("");
  const player = useRef<HTMLAudioElement>(null);

  const dispose = useCallback(() => {
    generation.current += 1;
    if (session.current) release(session.current);
    session.current = null;
    if (objectUrl.current) URL.revokeObjectURL(objectUrl.current);
    objectUrl.current = "";
  }, []);
  const cancel = useCallback(() => {
    player.current?.pause();
    dispose();
    setUrl("");
    setStatus("idle");
    onBusyChange(false);
  }, [dispose, onBusyChange]);

  useEffect(() => {
    function hidden() {
      if (document.visibilityState === "hidden") cancel();
    }
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("pagehide", cancel);
    return () => {
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("pagehide", cancel);
      dispose();
    };
  }, [cancel, dispose]);

  function fail(message: string) {
    cancel();
    setError(message);
  }
  function stop() {
    const current = session.current;
    if (!current || current.recorder.state === "inactive") return;
    clearTimeout(current.timer);
    setStatus("stopping");
    try { current.recorder.stop(); } catch { fail("Không thể hoàn tất bản thu."); }
  }
  async function start() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setError("Trình duyệt này chưa hỗ trợ ghi âm. Hãy thử Safari hoặc Chrome.");
      return;
    }
    cancel();
    setError("");
    stopCurrentSpeech();
    const token = generation.current;
    setStatus("requesting");
    onBusyChange(true);
    let stream: MediaStream | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      if (generation.current !== token) {
        stream.getTracks().forEach(track => track.stop());
        return;
      }
      const recorder = new MediaRecorder(stream);
      const current: Recording = { stream, recorder, chunks: [], bytes: 0 };
      session.current = current;
      recorder.ondataavailable = event => {
        if (session.current !== current || !event.data.size) return;
        current.bytes += event.data.size;
        if (current.bytes > maxBytes) { fail("Bản thu quá lớn. Hãy thử một đoạn ngắn hơn."); return; }
        current.chunks.push(event.data);
      };
      recorder.onerror = () => { if (session.current === current) fail("Ghi âm bị gián đoạn. Hãy thử lại."); };
      recorder.onstop = () => {
        if (session.current !== current) return;
        release(current);
        session.current = null;
        const blob = new Blob(current.chunks, { type: recorder.mimeType || current.chunks[0]?.type || "" });
        if (!blob.size) { fail("Chưa thu được âm thanh. Hãy thử lại."); return; }
        const next = URL.createObjectURL(blob);
        objectUrl.current = next;
        setUrl(next);
        setStatus("idle");
        onBusyChange(false);
      };
      recorder.start();
      setStatus("recording");
      current.timer = setTimeout(stop, 30_000);
    } catch {
      stream?.getTracks().forEach(track => track.stop());
      if (generation.current === token) fail("Không thể mở micro. Hãy kiểm tra quyền micro trong trình duyệt và thử lại.");
    }
  }

  return <section className="speaking-record" aria-label="Ghi âm luyện nói">
    <div className="practice-row"><strong>Giọng của bạn</strong><small>Tối đa 30 giây</small></div>
    {status === "recording" ? (
      <button type="button" onClick={stop} className="speaking-mic recording"><Square size={19} aria-hidden="true" /> Dừng ghi âm</button>
    ) : status === "requesting" ? (
      <button type="button" onClick={cancel}>Hủy yêu cầu micro</button>
    ) : (
      <button type="button" className="speaking-mic" onClick={() => void start()} disabled={status === "stopping"}>
        <Mic size={19} aria-hidden="true" />{status === "stopping" ? "Đang xử lý…" : url ? "Ghi lại" : "Bắt đầu ghi âm"}
      </button>
    )}
    <small role="status">{status === "requesting" ? "Đang chờ quyền micro…" : status === "recording" ? "Đang ghi âm…" : ""}</small>
    {error && <p role="alert">{error}</p>}
    {url && <><audio ref={player} controls src={url} aria-label="Nghe lại bản thu" /><button type="button" onClick={cancel}>Xóa bản thu</button></>}
    <small>Bản thu chỉ tồn tại trên thiết bị trong thẻ hiện tại, không tải lên máy chủ.</small>
  </section>;
}
