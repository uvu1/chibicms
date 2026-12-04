import { defineHandler } from "void";
import { googleToken } from "../../server/google-token";
import type { CalendarEvent } from "../../shared/calendar";
type GoogleEvent = {
  id: string;
  summary?: string;
  start: { date?: string; dateTime?: string };
  end: { date?: string; dateTime?: string };
};
async function normalize(calendar: string, event: GoogleEvent): Promise<CalendarEvent> {
  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([calendar, event.id])),
  );
  const slug =
    "event-" +
    Array.from(new Uint8Array(hash).slice(0, 16), (n) => n.toString(16).padStart(2, "0")).join("");
  return {
    slug,
    title: event.summary || "無題の予定",
    start: event.start.date || event.start.dateTime!,
    end: event.end.date || event.end.dateTime!,
    allDay: !!event.start.date,
  };
}
export const GET = defineHandler(async (c) => {
  c.header("Cache-Control", "private, no-store");
  const start = Date.parse(c.req.query("start") || ""),
    end = Date.parse(c.req.query("end") || "");
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    end <= start ||
    end - start > 32 * 86400000
  )
    return c.json({ error: "表示期間が不正です" }, 400);
  const {
    GOOGLE_CALENDAR_ID: id,
    GOOGLE_CALENDAR_SERVICE_EMAIL: email,
    GOOGLE_CALENDAR_PRIVATE_KEY: key,
  } = c.env;
  if (!id && !email && !key) {
    if (!import.meta.env.DEV) return { mode: "unconfigured", events: [] };
    const now = Date.now();
    return {
      mode: "sample",
      events:
        now >= start && now < end
          ? [
              await normalize("demo", {
                id: "community-meetup-" + new Date(now).toISOString().slice(0, 10),
                summary: "開発者ミートアップ",
                start: { dateTime: new Date(now).toISOString() },
                end: { dateTime: new Date(now + 3600000).toISOString() },
              }),
            ]
          : [],
    };
  }
  if (!id || !email || !key)
    return c.json({ error: "Google Calendar の接続設定を確認してください" }, 503);
  try {
    const token = await googleToken(
      email,
      key,
      "https://www.googleapis.com/auth/calendar.events.readonly",
    );
    const url = new URL(
      "https://www.googleapis.com/calendar/v3/calendars/" + encodeURIComponent(id) + "/events",
    );
    url.search = new URLSearchParams({
      timeMin: new Date(start - 86400000).toISOString(),
      timeMax: new Date(end + 86400000).toISOString(),
      singleEvents: "true",
      orderBy: "startTime",
      showDeleted: "false",
      maxResults: "2500",
      fields: "nextPageToken,items(id,summary,start,end)",
    }).toString();
    const events: CalendarEvent[] = [];
    let pageToken: string | undefined;
    do {
      if (pageToken) url.searchParams.set("pageToken", pageToken);
      const response = await fetch(url, { headers: { Authorization: "Bearer " + token } });
      if (!response.ok) throw Error();
      const page = (await response.json()) as { items?: GoogleEvent[]; nextPageToken?: string };
      events.push(...(await Promise.all((page.items || []).map((e) => normalize(id, e)))));
      pageToken = page.nextPageToken;
    } while (pageToken);
    return { mode: "connected", events };
  } catch {
    return c.json(
      { error: "Google Calendar を取得できませんでした。共有権限と接続設定を確認してください。" },
      502,
    );
  }
});
