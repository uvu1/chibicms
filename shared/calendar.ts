export type CalendarEvent = {
  slug: string;
  title: string;
  start: string;
  end: string;
  allDay: boolean;
};
export function eventDate(value: string, allDay: boolean) {
  return new Date(allDay ? value + "T00:00:00" : value);
}
export function occursOn(event: CalendarEvent, day: Date) {
  const next = new Date(day.getFullYear(), day.getMonth(), day.getDate() + 1);
  const start = eventDate(event.start, event.allDay).getTime(),
    end = eventDate(event.end, event.allDay).getTime();
  return start < next.getTime() && Math.max(end, start + 1) > day.getTime();
}
