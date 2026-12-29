import { useState, type FormEvent } from "react";
import { CalendarPlus } from "lucide-react";
import { makeStudyReminder, validStudyReminder } from "./calendarReminder";

export function ReminderSettings() {
  const [time, setTime] = useState("20:00");
  const [minutes, setMinutes] = useState("15");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const valid = validStudyReminder(time, Number(minutes));

  function download(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid) return;
    setNotice("");
    setError("");
    try {
      const text = makeStudyReminder(time, Number(minutes), new Date(), crypto.randomUUID());
      const url = URL.createObjectURL(new Blob([text], { type: "text/calendar;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "tengo-nhac-hoc.ics";
      document.body.append(anchor);
      try {
        anchor.click();
        setNotice("Đã yêu cầu tải tệp lịch. Hãy mở hoặc nhập tệp vào ứng dụng lịch và bật thông báo.");
      } finally {
        anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
    } catch {
      setError("Không thể tải tệp lịch. Hãy thử lại.");
    }
  }

  return <section className="card stack" aria-labelledby="settings-reminder-heading">
    <h2 id="settings-reminder-heading">Nhắc học qua lịch</h2>
    <form className="stack" onSubmit={download}>
      <div className="form-grid">
        <label>Giờ nhắc mỗi ngày
          <input type="time" required value={time} onChange={event => { setTime(event.target.value); setNotice(""); }} />
        </label>
        <label>Thời lượng học (phút)
          <input type="number" min={1} max={480} step={1} required value={minutes}
            onChange={event => { setMinutes(event.target.value); setNotice(""); }} />
        </label>
      </div>
      <button className="primary" type="submit" disabled={!valid}>
        <CalendarPlus size={18} aria-hidden="true" /> Tải tệp nhắc học
      </button>
      {notice && <p className="success" role="status">{notice}</p>}
      {error && <p className="export-error" role="alert">{error}</p>}
    </form>
    <small className="muted">
      Lịch lặp mỗi ngày theo giờ địa phương. Tengo không tự thêm lịch hoặc gửi thông báo nền.
      Nếu đổi giờ, hãy xóa sự kiện cũ trong ứng dụng lịch trước khi nhập bản mới.
    </small>
  </section>;
}
