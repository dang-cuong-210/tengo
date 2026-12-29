const validTime = /^([01]\d|2[0-3]):[0-5]\d$/;

export function validStudyReminder(time: string, minutes: number) {
  return validTime.test(time) && Number.isInteger(minutes) && minutes >= 1 && minutes <= 480;
}

const pad = (number: number) => String(number).padStart(2, "0");
function localDate(date: Date) {
  return String(date.getFullYear()).padStart(4, "0") + pad(date.getMonth() + 1) + pad(date.getDate());
}

export function makeStudyReminder(time: string, minutes: number, now: Date, id: string) {
  if (!validStudyReminder(time, minutes) || !Number.isFinite(now.getTime()) || !/^[a-zA-Z0-9-]{1,36}$/.test(id))
    throw new Error("Thời gian nhắc học không hợp lệ.");

  const [hour, minute] = time.split(":").map(Number);
  const firstDay = new Date(now.getTime());
  if (hour * 60 + minute <= now.getHours() * 60 + now.getMinutes())
    firstDay.setDate(firstDay.getDate() + 1);

  // A floating local start intentionally follows the calendar's local clock.
  // No account identifier, private study data or timezone lookup is included.
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Tengo//Daily Study Reminder//VI",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    "UID:" + id + "@tengo-masterlanguage.vercel.app",
    "DTSTAMP:" + now.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z"),
    "DTSTART:" + localDate(firstDay) + "T" + pad(hour) + pad(minute) + "00",
    "DURATION:PT" + minutes + "M",
    "RRULE:FREQ=DAILY",
    "TRANSP:TRANSPARENT",
    "SUMMARY:Tengo - Học mỗi ngày",
    "DESCRIPTION:Mở Tengo để học và ôn tập.",
    "URL:https://tengo-masterlanguage.vercel.app/",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:PT0S",
    "DESCRIPTION:Đến giờ học cùng Tengo.",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}
