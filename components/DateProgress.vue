<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from "vue";

const now = ref(new Date());
const weekday = new Intl.DateTimeFormat("ja-JP", { weekday: "long" });
const periods = computed(() => {
  const date = now.value;
  const year = date.getFullYear(),
    month = date.getMonth(),
    day = date.getDate();
  function elapsed(start: Date, end: Date) {
    return ((100 * (date.getTime() - start.getTime())) / (end.getTime() - start.getTime())).toFixed(
      1,
    );
  }
  return [
    {
      label: "今日",
      value: elapsed(new Date(year, month, day), new Date(year, month, day + 1)),
      color: "var(--pink)",
    },
    {
      label: "今月",
      value: elapsed(new Date(year, month, 1), new Date(year, month + 1, 1)),
      color: "var(--accent-soft)",
    },
    {
      label: "今年",
      value: elapsed(new Date(year, 0, 1), new Date(year + 1, 0, 1)),
      color: "var(--accent)",
    },
  ];
});
let timer: number;
onMounted(() => {
  timer = window.setInterval(() => {
    now.value = new Date();
  }, 1000);
});
onBeforeUnmount(() => window.clearInterval(timer));
</script>
<template>
  <section class="date-card" aria-label="日付と経過率">
    <div class="date">
      <span>{{ now.getFullYear() }}年 {{ now.getMonth() + 1 }}月</span
      ><strong>{{ now.getDate() }}日</strong><span>{{ weekday.format(now) }}</span>
    </div>
    <div class="meters">
      <div v-for="period in periods" :key="period.label">
        <div class="reading"><span>{{ period.label }}</span><b>{{ period.value }}%</b></div>
        <div
          class="track"
          role="progressbar"
          :aria-label="period.label + 'の経過率'"
          :aria-valuenow="Number(period.value)"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <i :style="{ width: period.value + '%', backgroundColor: period.color }"></i>
        </div>
      </div>
    </div>
  </section>
</template>
<style scoped>
.date-card {
  display: grid;
  grid-template-columns: minmax(0, 0.9fr) minmax(0, 1fr);
  align-items: center;
  gap: 16px;
  padding: 20px 16px;
  background: white;
  border: 1px solid var(--line);
  border-radius: 14px;
  color: var(--muted);
  font-variant-numeric: tabular-nums;
}
.date {
  display: grid;
  gap: 8px;
  text-align: center;
  font-size: 14px;
  white-space: nowrap;
}
.date strong {
  color: #ab3872;
  font-size: clamp(29px, 2.5vw, 38px);
  line-height: 1.15;
  font-weight: 500;
}
.meters {
  display: grid;
  gap: 12px;
}
.reading {
  display: flex;
  justify-content: space-between;
  gap: 4px;
  font-size: 13px;
}
.track {
  height: 5px;
  margin-top: 4px;
  border-radius: 5px;
  background: var(--tint);
  overflow: hidden;
}
.track i {
  display: block;
  height: 100%;
  border-radius: inherit;
}
</style>
