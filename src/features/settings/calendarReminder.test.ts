import { describe, expect, it } from "vitest";
import { makeStudyReminder, validStudyReminder } from "./calendarReminder";

describe("daily reminder calendar export", () => {
  it("creates a private floating local-time event with a daily display alarm", () => {
    const now = new Date(2026, 11, 29, 8, 15, 0);
    const text = makeStudyReminder("20:30", 15, now, "example-id");
    expect(text).toContain("DTSTART:20261229T203000\r\n");
    expect(text).toContain("RRULE:FREQ=DAILY\r\n");
    expect(text).toContain("DURATION:PT15M\r\n");
    expect(text).toContain("ACTION:DISPLAY\r\nTRIGGER:PT0S");
    expect(text).toContain("URL:https://tengo-masterlanguage.vercel.app/");
    expect(text.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(text).not.toContain("TZID");
    expect(text.split("\r\n").every(line => new TextEncoder().encode(line).length <= 75)).toBe(true);
  });

  it("starts tomorrow when the time has already passed, including a year boundary", () => {
    const now = new Date(2026, 11, 31, 21, 0);
    expect(makeStudyReminder("07:00", 30, now, "id")).toContain("DTSTART:20270101T070000");
    expect(makeStudyReminder("21:00", 1, now, "id")).toContain("DTSTART:20270101T210000");
  });

  it("rejects invalid times, duration and unsafe UID values", () => {
    expect(validStudyReminder("24:00", 15)).toBe(false);
    expect(validStudyReminder("20:00", 0)).toBe(false);
    expect(validStudyReminder("20:00", 2.5)).toBe(false);
    expect(validStudyReminder("20:00", 481)).toBe(false);
    expect(() => makeStudyReminder("20:00", 15, new Date(), "bad\r\nEND:VEVENT")).toThrow();
  });
});
