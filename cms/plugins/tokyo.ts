import type { CalendarEvent } from "../../shared/calendar.ts";

export const tokyoDay = (time: number) => new Date(time + 9 * 3600000).toISOString().slice(0, 10);
export const midnight = (day: string) => Date.parse(day + "T00:00:00+09:00");
const instant = (event: CalendarEvent, value: string) =>
  event.allDay ? midnight(value) : Date.parse(value);
export function includesDay(event: CalendarEvent, day: string) {
  const start = instant(event, event.start);
  return (
    start < midnight(day) + 86400000 &&
    Math.max(start + 1, instant(event, event.end)) > midnight(day)
  );
}
export function participantDraft(event: CalendarEvent) {
  const date = new Date(instant(event, event.start)).toLocaleDateString("ja-JP", {
    timeZone: "Asia/Tokyo",
    dateStyle: "long",
  });
  const title = event.title.replace(/https?:\/\/\S+/gi, "").trim() || "無題の予定";
  return {
    op: "save",
    slug: event.slug,
    title: title + " 参加記",
    revision: "",
    body: `開催日：${date}\n\n## 参加のきっかけ\n\n\n## 印象に残ったこと\n\n\n## 感想\n`,
  };
}
