import { test } from "node:test";
import assert from "node:assert/strict";
import { occursOn } from "../shared/calendar.ts";

test("終日と時間指定の複数日イベントの終了境界", () => {
  for (const allDay of [true, false]) {
    const event = {
      slug: "event-example",
      title: "ミートアップ",
      allDay,
      start: allDay ? "2026-12-03" : new Date(2026, 11, 3, 23).toISOString(),
      end: allDay ? "2026-12-05" : new Date(2026, 11, 5, 0).toISOString(),
    };
    assert.deepEqual(
      [2, 3, 4, 5].map((day) => occursOn(event, new Date(2026, 11, day))),
      [false, true, true, false],
    );
  }
});
