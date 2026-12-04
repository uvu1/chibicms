<script setup lang="ts">
import { computed } from "vue";
type Article = {
  slug: string;
  title: string;
  tags: string[];
  updated: string;
  status: string;
  channels: { name: string; pending: boolean }[];
};
const props = defineProps<{ articles: Article[] }>();
const emit = defineEmits<{ edit: [slug: string] }>();
const search = defineModel<string>("search", { required: true }),
  tag = defineModel<string>("tag", { required: true }),
  filter = defineModel<string>("filter", { required: true });
const states = ["", "下書き", "更新あり", "公開済み"];
const tags = computed(() =>
  [...new Set(props.articles.flatMap((a) => a.tags))].sort((a, b) => a.localeCompare(b, "ja")),
);
const matches = computed(() => {
  const query = search.value.trim().toLowerCase();
  return props.articles.filter(
    (a) =>
      (!tag.value || a.tags.includes(tag.value)) &&
      (a.title + " " + a.slug).toLowerCase().includes(query),
  );
});
const visible = computed(() =>
  matches.value.filter((a) => !filter.value || a.status === filter.value),
);
const day = new Intl.DateTimeFormat("ja-JP", { year: "numeric", month: "2-digit", day: "2-digit" });
function reset() {
  search.value = "";
  tag.value = "";
  filter.value = "";
}
</script>
<template>
  <section class="library screen" aria-label="記事ライブラリ">
    <div class="state-tabs" role="group" aria-label="掲載状態">
      <button
        v-for="state in states"
        :key="state"
        :aria-pressed="state === filter"
        @click="filter = state"
      >
        {{ state || "すべて"
        }}<span>{{
          state ? matches.filter((a) => a.status === state).length : matches.length
        }}</span>
      </button>
    </div>
    <div class="tools">
      <label class="search-field"
        ><i aria-hidden="true"></i
        ><input v-model="search" aria-label="検索" placeholder="タイトル・slug で検索"
      /></label>
      <select v-model="tag" aria-label="タグ">
        <option value="">すべてのタグ</option>
        <option v-for="t in tags" :key="t">{{ t }}</option>
      </select>
      <span class="count" aria-live="polite">{{ visible.length }} 件</span>
    </div>
    <div v-if="visible.length" class="sheet">
      <div aria-hidden="true" class="columns labels">
        <span>記事</span><span>掲載状態</span><span>掲載先</span><span>最終更新</span>
      </div>
      <ul>
        <li v-for="a in visible" :key="a.slug">
          <button class="columns article-row" @click="emit('edit', a.slug)">
            <span class="identity"
              ><span class="cover" aria-hidden="true"></span
              ><span class="copy">
                <strong>{{ a.title }}</strong
                ><span class="tags"><span v-for="t in a.tags" :key="t">#{{ t }}</span></span>
              </span></span
            >
            <span class="state" :data-state="a.status">{{ a.status }}</span>
            <span class="channels"
              ><span
                v-for="c in a.channels"
                :key="c.name"
                class="channel"
                :class="{ pending: c.pending }"
                >{{ c.name }}<em v-if="c.pending">未反映</em></span
              ><span v-if="!a.channels.length" class="unpublished">未掲載</span></span
            >
            <time v-if="a.updated" :datetime="a.updated">{{ day.format(new Date(a.updated)) }}</time
            ><span v-else class="unpublished">—</span>
          </button>
        </li>
      </ul>
    </div>
    <div v-else class="empty">
      <h2>{{ articles.length ? "条件に一致する記事がありません" : "記事がまだありません" }}</h2>
      <button v-if="articles.length" @click="reset">絞り込みを解除</button>
    </div>
  </section>
</template>
<style scoped>
.library {
  min-width: 0;
}
.state-tabs {
  display: flex;
  gap: clamp(8px, 2vw, 28px);
  border-bottom: 1px solid var(--line);
  flex-wrap: wrap;
}
.state-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 2px 12px;
  border: 0;
  border-bottom: 3px solid transparent;
  margin-bottom: -1px;
  background: transparent;
  border-radius: 0;
  color: var(--muted);
}
.state-tabs button[aria-pressed="true"] {
  border-color: var(--accent);
  color: var(--accent);
}
.state-tabs span {
  min-width: 1.5em;
  background: var(--tint);
  border-radius: 5px;
  font: 700 12px/1.5 var(--display);
  font-variant-numeric: tabular-nums;
}
.tools {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 20px 0 14px;
}
.tools select,
.search-field {
  height: 40px;
  border: 1px solid var(--line);
  border-radius: 8px;
  background: var(--surface);
}
.search-field {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 14px;
  width: min(350px, 50%);
}
.search-field:focus-within {
  outline: 2px solid var(--accent);
  outline-offset: 1px;
}
.search-field i {
  width: 13px;
  height: 13px;
  border: 1.5px solid var(--muted);
  border-radius: 50%;
  position: relative;
  flex: none;
}
.search-field i::after {
  content: "";
  position: absolute;
  right: -4px;
  bottom: -2px;
  width: 6px;
  height: 2px;
  background: var(--muted);
  transform: rotate(45deg);
}
.search-field input {
  width: 100%;
  min-width: 0;
  border: 0;
  outline: 0;
  background: transparent;
  font-size: 14px;
}
.tools select {
  width: auto;
  max-width: 40%;
  font-size: 14px;
  padding: 6px 10px;
}
.count {
  margin-left: auto;
  white-space: nowrap;
  font-size: 14px;
  color: var(--muted);
}
.sheet,
.empty {
  border: 1px solid var(--line);
  border-radius: 12px;
  box-shadow: var(--shadow);
  background: var(--surface);
}
.sheet ul {
  margin: 0;
  padding: 0;
  list-style: none;
}
.sheet li + li {
  border-top: 1px solid var(--line);
}
.columns {
  display: grid;
  grid-template-columns: minmax(160px, 1fr) 85px minmax(105px, 0.52fr) 88px;
  align-items: center;
  gap: 16px;
  padding: 12px 18px;
}
.labels {
  background: var(--tint);
  border-radius: 11px 11px 0 0;
  color: var(--muted);
  font-size: 13px;
  font-weight: 700;
}
.article-row {
  width: 100%;
  padding-block: 18px;
  border: 0;
  border-radius: 0;
  background: transparent;
  text-align: left;
}
.sheet li:last-child button {
  border-radius: 0 0 11px 11px;
}
.article-row:hover,
.article-row:focus-visible {
  background: color-mix(in srgb, var(--tint) 55%, white);
}
.article-row:focus-visible {
  outline-offset: -3px;
}
.identity {
  display: flex;
  gap: 14px;
  align-items: center;
  min-width: 0;
}
.cover {
  display: grid;
  place-items: center;
  width: 43px;
  height: 48px;
  flex: none;
  border-radius: 5px 9px 9px 5px;
  border-left: 3px solid var(--accent-soft);
  background: var(--sky);
  font-size: 22px;
}
.cover::before {
  content: "";
  display: block;
  width: 16px;
  height: 20px;
  border: 1.5px solid var(--accent);
  border-radius: 2px;
  background:
    linear-gradient(var(--accent-soft), var(--accent-soft)) 3px 5px/9px 2px no-repeat,
    linear-gradient(var(--accent-soft), var(--accent-soft)) 3px 10px/7px 2px no-repeat,
    var(--surface);
}
.copy strong {
  display: block;
  font-size: 16px;
  line-height: 1.5;
  overflow-wrap: anywhere;
}
.tags,
.channels {
  display: flex;
  flex-wrap: wrap;
  gap: 5px 8px;
}
.tags {
  font-size: 13px;
  font-weight: 500;
  color: var(--muted);
  overflow-wrap: anywhere;
}
.tags:not(:empty) {
  margin-top: 4px;
}
.state {
  justify-self: start;
  white-space: nowrap;
  padding: 4px 9px;
  border-radius: 5px;
  background: #eff0f2;
  font-size: 13px;
  color: var(--muted);
}
.state[data-state="更新あり"] {
  background: #fff0dc;
  color: #815018;
}
.state[data-state="公開済み"] {
  background: var(--tint);
  color: var(--accent);
}
.channel {
  border: 1px solid var(--line);
  border-radius: 5px;
  padding: 2px 6px;
  font-size: 13px;
}
.channel.pending {
  border-color: #d59b60;
}
.channel em {
  margin-left: 5px;
  font-size: 12px;
  font-style: normal;
  color: #815018;
}
.unpublished,
time {
  color: var(--muted);
  font-size: 13px;
  font-weight: 500;
}
time {
  font-variant-numeric: tabular-nums;
}
.empty {
  text-align: center;
  padding: 40px 14px;
}
.empty h2 {
  font-size: 18px;
}
.empty button {
  margin-top: 14px;
}
@media (max-width: 920px) {
  .columns {
    gap: 10px;
    padding-inline: 12px;
  }
  .cover {
    width: 34px;
    height: 40px;
  }
  .identity {
    gap: 9px;
  }
}
@media (max-width: 760px) {
  .labels {
    display: none;
  }
  .article-row {
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 10px;
    padding: 14px;
  }
  .identity {
    grid-column: 1/-1;
  }
  .channels {
    grid-column: 1/-1;
    grid-row: 3;
  }
  .state {
    grid-column: 1;
  }
  time {
    justify-self: end;
  }
  .tools {
    flex-wrap: wrap;
  }
  .search-field {
    width: 100%;
  }
  .tools select {
    max-width: 78%;
  }
  .state-tabs {
    gap: 8px;
  }
  .state-tabs button {
    font-size: 13px;
  }
  .sheet li:first-child button {
    border-top-left-radius: 11px;
    border-top-right-radius: 11px;
  }
}
</style>
