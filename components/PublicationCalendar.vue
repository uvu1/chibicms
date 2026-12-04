<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { names, type Target } from "../shared/articles";
import { eventDate, occursOn, type CalendarEvent } from "../shared/calendar";
type Entry = { id: string; slug: string; title: string; due: number; targets: Target[] };
const props = defineProps<{ entries: Entry[]; articleSlugs: string[]; workspaceReady: boolean }>();
defineEmits<{ open: [slug: string]; report: [event: CalendarEvent] }>();
const selected = ref(new Date());
const weekdays = ["日", "月", "火", "水", "木", "金", "土"];
const fullDate = new Intl.DateTimeFormat("ja-JP", { dateStyle: "full" });
const monthLabel = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "long" });
const time = new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit" });
const month = computed(() => new Date(selected.value.getFullYear(), selected.value.getMonth(), 1));
const monthDays = computed(() => {
  const y = month.value.getFullYear(),
    m = month.value.getMonth();
  const last = new Date(y, m + 1, 0).getDate();
  return Array.from({ length: last }, (_, i) => new Date(y, m, i + 1));
});
const byDate = computed(() => {
  const grouped = new Map<string, Entry[]>();
  for (const entry of props.entries) {
    const key = new Date(entry.due).toDateString();
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key)!.push(entry);
  }
  return grouped;
});
function entriesFor(date: Date) {
  return byDate.value.get(date.toDateString()) ?? [];
}
const events = ref<CalendarEvent[]>([]),
  mode = ref("loading"),
  reload = ref(0);
watch(
  [() => month.value.getTime(), reload],
  async ([start], _, onCleanup) => {
    const controller = new AbortController();
    onCleanup(() => controller.abort());
    const from = new Date(start),
      until = new Date(from.getFullYear(), from.getMonth() + 1, 1);
    events.value = [];
    mode.value = "loading";
    try {
      const params = new URLSearchParams({ start: from.toISOString(), end: until.toISOString() });
      const response = await fetch("/api/calendar?" + params, { signal: controller.signal });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (!controller.signal.aborted) {
        events.value = data.events;
        mode.value = data.mode;
      }
    } catch {
      if (!controller.signal.aborted) mode.value = "error";
    }
  },
  { immediate: true },
);
const eventsByDay = computed(
  () =>
    new Map(
      monthDays.value.map((day) => [day.getDate(), events.value.filter((e) => occursOn(e, day))]),
    ),
);
function eventsFor(day: Date) {
  return eventsByDay.value.get(day.getDate()) || [];
}
function moveMonth(offset: number) {
  selected.value = new Date(month.value.getFullYear(), month.value.getMonth() + offset, 1);
}
</script>
<template>
  <aside class="calendar paper" aria-label="公開カレンダー">
    <h2>公開カレンダー</h2>
    <div class="month">
      <strong aria-live="polite">{{ monthLabel.format(month) }}</strong>
      <div>
        <button aria-label="前の月" @click="moveMonth(-1)">‹</button
        ><button @click="selected = new Date()">今日</button
        ><button aria-label="次の月" @click="moveMonth(1)">›</button>
      </div>
    </div>
    <div class="dates" :key="month.getTime()">
      <span v-for="w in weekdays" :key="w" class="weekday">{{ w }}</span>
      <button
        v-for="(day, index) in monthDays"
        :key="day.getTime()"
        class="day"
        :style="index === 0 ? { gridColumnStart: day.getDay() + 1 } : undefined"
        :aria-label="
          fullDate.format(day) +
          '、予約' +
          entriesFor(day).length +
          '件、イベント' +
          eventsFor(day).length +
          '件'
        "
        :aria-current="day.toDateString() === new Date().toDateString() ? 'date' : undefined"
        :aria-pressed="day.getDate() === selected.getDate()"
        @click="selected = day"
      >
        {{ day.getDate()
        }}<span class="marks" aria-hidden="true"
          ><i v-if="entriesFor(day).length"></i
          ><i v-if="eventsFor(day).length" class="event-dot"></i
        ></span>
      </button>
    </div>
    <div class="legend"><span>● 公開予約</span><span>● イベント</span></div>
    <div class="agenda" :key="selected.getTime()">
      <h3>{{ selected.getMonth() + 1 }}月{{ selected.getDate() }}日の公開予定</h3>
      <p v-if="!workspaceReady">公開予約を読み込み中…</p>
      <p v-else-if="!entriesFor(selected).length">予約はありません。</p>
      <button
        v-for="entry in entriesFor(selected)"
        :key="entry.id"
        class="entry"
        @click="$emit('open', entry.slug)"
      >
        <time :datetime="new Date(entry.due).toISOString()">{{ time.format(entry.due) }}</time
        ><span
          ><strong>{{ entry.title }}</strong
          ><span>{{ entry.targets.map((t) => names[t]).join("・") }}</span></span
        >
      </button>
    </div>
    <div class="agenda google">
      <div class="month">
        <h3>Google Calendar <small v-if="mode === 'sample'">サンプル</small></h3>
        <button v-if="mode === 'connected'" @click="reload++">更新</button>
      </div>
      <p v-if="mode === 'loading'">予定を読み込み中…</p>
      <p v-else-if="mode === 'unconfigured'">カレンダーが未接続です。</p>
      <p v-else-if="mode === 'error'">
        予定を取得できませんでした。<button @click="reload++">再読み込み</button>
      </p>
      <p v-else-if="!eventsFor(selected).length">この日のイベントはありません。</p>
      <div v-for="event in eventsFor(selected)" :key="event.slug" class="event-row">
        <span>{{
          event.allDay
            ? "終日"
            : fullDate.format(eventDate(event.start, false)) +
              " " +
              time.format(eventDate(event.start, false))
        }}</span>
        <strong>{{ event.title }}</strong>
        <button :disabled="!workspaceReady" @click="$emit('report', event)">
          {{ articleSlugs.includes(event.slug) ? "参加記事を開く" : "参加記事を書く" }}
        </button>
      </div>
    </div>
  </aside>
</template>
<style scoped>
.calendar {
  min-width: 0;
  padding: 20px;
  align-self: start;
}
.calendar h2 {
  font-size: 19px;
  margin: 0 0 18px;
}
.month,
.month div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 4px;
}
.month button {
  min-width: 30px;
  padding: 4px 6px;
}
.month button[aria-label] {
  font-size: 20px;
  line-height: 1.2;
}
.dates {
  margin: 15px 0;
  display: grid;
  grid-template-columns: repeat(7, minmax(0, 1fr));
  gap: 3px;
}
.weekday {
  text-align: center;
  font-size: 13px;
  color: var(--muted);
  padding-block: 5px;
}
.day {
  position: relative;
  border: 1px solid transparent;
  background: none;
  padding: 6px 0 9px;
  min-height: 35px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.day[aria-current] {
  border-color: var(--accent-soft);
}
.day[aria-pressed="true"] {
  background: var(--accent);
  color: white;
}
.day:hover {
  background: var(--tint);
  color: var(--ink);
}
.legend {
  display: flex;
  gap: 12px;
  margin-bottom: 12px;
  font-size: 12px;
  color: var(--accent);
}
.legend span:last-child {
  color: #9b3167;
}
.marks {
  position: absolute;
  bottom: 3px;
  left: 0;
  right: 0;
  display: flex;
  justify-content: center;
  gap: 3px;
}
.marks .event-dot {
  background: var(--pink);
}
.event-row {
  display: grid;
  justify-items: start;
  gap: 6px;
  margin-top: 12px;
}
.event-row span {
  color: var(--muted);
  font-size: 13px;
}
.event-row strong {
  overflow-wrap: anywhere;
}
.google {
  margin-top: 16px;
}
.day i {
  width: 4px;
  height: 4px;
  border-radius: 50%;
  background: currentColor;
}
.agenda {
  border-top: 1px solid var(--line);
  padding-top: 14px;
}
.agenda h3 {
  font-size: 15px;
  margin: 0;
}
.agenda p,
.entry span span {
  font-size: 14px;
  color: var(--muted);
}
.agenda p {
  margin: 8px 0 0;
}
.entry {
  display: flex;
  gap: 10px;
  text-align: left;
  width: 100%;
  padding: 12px 0;
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
}
.entry time {
  color: var(--accent);
  font-variant-numeric: tabular-nums;
}
.entry span span {
  display: block;
  font-weight: 400;
}
.entry strong {
  overflow-wrap: anywhere;
}
</style>
