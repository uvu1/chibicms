<script setup lang="ts">
import { ref, watch, computed, onMounted, onBeforeUnmount, defineAsyncComponent } from "vue";
import { names, targets, days, unpack, validImage, type Target } from "../shared/articles";
import "../styles/workspace.css";
import { eventDate, type CalendarEvent } from "../shared/calendar";
import ArticleLibrary from "../components/ArticleLibrary.vue";
import DateProgress from "../components/DateProgress.vue";
import PublicationCalendar from "../components/PublicationCalendar.vue";
import WorkspaceNav from "../components/WorkspaceNav.vue";
const MarkdownEditor = defineAsyncComponent(() => import("../components/MarkdownEditor.vue"));
const Preview = defineAsyncComponent(() => import("../components/Preview.vue"));
const state = ref<any>({ articles: [], jobs: [], results: [], metrics: [], publications: [] });
const ready = ref(false);
const mounted = ref(false);
const view = ref("home"),
  tab = ref("執筆"),
  search = ref(""),
  tag = ref(""),
  filter = ref(""),
  message = ref(""),
  error = ref(""),
  login = ref(false),
  busy = ref(false);
const draft = ref<any>({}),
  dirty = ref(false),
  tagText = ref(""),
  medium = ref<Target>("site");
const selected = ref<Target[]>([]),
  scope = ref("public"),
  timing = ref("now"),
  due = ref(""),
  fail = ref(""),
  fileInput = ref<HTMLInputElement>();
const imageData = ref<Record<string, string>>({}),
  images = ref<Record<string, string>>({});
const titleOf = (slug: string) =>
  state.value.articles.find((a: any) => a.slug === slug)?.meta.title || slug;
const pubs = (slug: string) => state.value.publications.filter((p: any) => p.slug === slug);
function status(a: any) {
  const p = pubs(a.slug);
  return !p.length
    ? "下書き"
    : p.some((v: any) => v.revision !== a.revision)
      ? "更新あり"
      : "公開済み";
}
const library = computed(() =>
  state.value.articles.map((a: any) => ({
    slug: a.slug,
    title: a.meta.title,
    tags: a.meta.topics ?? a.meta.tags ?? [],
    updated: a.updated,
    status: status(a),
    channels: pubs(a.slug).map((p: any) => ({
      name: names[p.target],
      pending: p.revision !== a.revision,
    })),
  })),
);
const jobs = computed(() => state.value.jobs.filter((j: any) => j.slug === draft.value.slug));
const scheduled = computed(() =>
  state.value.jobs
    .filter((j: any) => j.state === "scheduled")
    .sort((a: any, b: any) => a.due - b.due),
);
const calendarEntries = computed(() =>
  scheduled.value.map((j: any) => ({
    id: j.id,
    slug: j.slug,
    title: titleOf(j.slug),
    due: j.due,
    targets: JSON.parse(j.targets) as Target[],
  })),
);
const failed = computed(() => state.value.results.filter((r: any) => r.status === "failed"));
const ranking = computed(() =>
  state.value.articles
    .map((a: any) => {
      const rows = state.value.metrics.filter(
        (m: any) => m.slug === a.slug && days(7).includes(m.day) && m.views !== null,
      );
      return {
        ...a,
        total: rows.reduce((n: number, m: any) => n + m.views, 0),
        known: rows.length,
        partial: rows.length < 7 * pubs(a.slug).length,
      };
    })
    .filter((a: any) => a.known)
    .sort((a: any, b: any) => b.total - a.total),
);
const metrics = computed(() => state.value.metrics.filter((m: any) => m.slug === draft.value.slug));
const series = computed(() =>
  days(30).map((day) => {
    const rows = metrics.value.filter((m: any) => m.day === day && m.views !== null);
    return { day, pv: rows.length ? rows.reduce((sum: number, m: any) => sum + m.views, 0) : null };
  }),
);
const seriesMax = computed(() => Math.max(1, ...series.value.map((d) => d.pv || 0)));
const lastMetric = computed(
  () =>
    metrics.value
      .map((m: any) => m.day)
      .sort()
      .at(-1) || "—",
);
const metric = (day: string, t: Target) =>
  metrics.value.find((m: any) => m.day === day && m.target === t)?.views;
const sumDay = (day: string) =>
  ranking.value.reduce(
    (n: number, a: any) =>
      n +
      state.value.metrics
        .filter((m: any) => m.slug === a.slug && m.day === day)
        .reduce((k: number, m: any) => k + (m.views || 0), 0),
    0,
  );
const totals = computed(() => days(7).map((day) => ({ day, value: sumDay(day) })));
let stateVersion = 0;
async function refresh() {
  const version = ++stateVersion;
  const r = await fetch("/api/state");
  if (r.status === 401) {
    login.value = true;
    return;
  }
  if (!r.ok) throw Error("データを読み込めませんでした (" + r.status + ")");
  const data = await r.json();
  if (version !== stateVersion) return;
  state.value = data;
  login.value = false;
  ready.value = true;
}
async function change(data: any) {
  const r = await fetch("/api/change", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
  const body = await r.json();
  if (!r.ok) throw Object.assign(Error(body.error || "操作に失敗しました"), { status: r.status });
  return body;
}
async function action(fn: () => Promise<void>) {
  if (busy.value) return;
  busy.value = true;
  message.value = "";
  error.value = "";
  try {
    await fn();
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e);
  } finally {
    busy.value = false;
  }
}
function leave() {
  if (saving.value) {
    message.value = "下書きを保存中です。保存後に移動できます";
    return false;
  }
  if (dirty.value && !window.confirm("未保存の変更を破棄しますか？")) return false;
  clearTimeout(saveTimer);
  conflicted.value = false;
  return true;
}
function go(v: string) {
  if (!leave()) return;
  dirty.value = false;
  view.value = v;
  message.value = "";
  error.value = "";
}
function edit(slug?: string, section = "執筆") {
  if (!leave()) return;
  const a = state.value.articles.find((a: any) => a.slug === slug);
  draft.value = {
    slug: a?.slug || "article-" + crypto.randomUUID().slice(0, 12),
    title: a?.meta.title || "",
    body: a?.body || "",
    revision: a?.revision || "",
  };
  tagText.value = (a?.meta.topics || a?.meta.tags || []).join(", ");
  imageData.value = {};
  images.value = {};
  dirty.value = false;
  selected.value = pubs(draft.value.slug).map((p: any) => p.target);
  scope.value = "public";
  due.value = "";
  fail.value = "";
  timing.value = "now";
  view.value = "editor";
  tab.value = section;
  error.value = "";
  message.value = "";
  window.scrollTo(0, 0);
}
function writeReport(event: CalendarEvent) {
  const existing = state.value.articles.find((a: any) => a.slug === event.slug);
  if (existing) {
    edit(existing.slug);
    return;
  }
  edit();
  draft.value.slug = event.slug;
  draft.value.title = event.title + " 参加記";
  draft.value.body =
    "開催日：" +
    eventDate(event.start, event.allDay).toLocaleDateString("ja-JP", { dateStyle: "long" }) +
    "\n\n## 参加のきっかけ\n\n\n## 印象に残ったこと\n\n\n## 感想\n";
  markEdited();
}
const saving = ref(false);
let editVersion = 0;
let saveTimer: ReturnType<typeof setTimeout>;
const conflicted = ref(false);
function scheduleSave() {
  clearTimeout(saveTimer);
  if (dirty.value && draft.value.title.trim() && !conflicted.value)
    saveTimer = setTimeout(save, 2000);
}
function markEdited() {
  editVersion++;
  dirty.value = true;
  if (!conflicted.value) {
    error.value = "";
    message.value = draft.value.title.trim()
      ? "未保存の変更があります"
      : "タイトルを入力すると自動保存します";
  }
  scheduleSave();
}
async function save() {
  clearTimeout(saveTimer);
  if (saving.value || !dirty.value || !draft.value.title.trim() || conflicted.value) return;
  const version = editVersion;
  const imageNames = Object.keys(imageData.value);
  saving.value = true;
  message.value = "下書きを保存中…";
  error.value = "";
  try {
    const a = await change({
      op: "save",
      ...draft.value,
      topics: tagText.value
        .split(/[,、]/)
        .map((s) => s.trim())
        .filter(Boolean),
      images: imageData.value,
    });
    stateVersion++;
    const article = {
      slug: a.slug,
      revision: a.revision,
      updated: a.updated || new Date().toISOString(),
      ...unpack(a.source),
    };
    state.value.articles = [
      article,
      ...state.value.articles.filter((item: any) => item.slug !== a.slug),
    ];
    draft.value.revision = a.revision;
    for (const name of imageNames) {
      delete imageData.value[name];
      delete images.value[name];
    }
    dirty.value = version !== editVersion;
    if (dirty.value) scheduleSave();
    else notify("下書きを保存しました");
  } catch (e) {
    clearTimeout(saveTimer);
    conflicted.value = e instanceof Error && "status" in e && e.status === 409;
    message.value = "";
    error.value = "下書きは未保存です。" + (e instanceof Error ? e.message : String(e));
  } finally {
    saving.value = false;
  }
}
async function publish() {
  if (dirty.value || !draft.value.revision) throw Error("先に下書きを保存してください");
  if (timing.value === "later" && !due.value) throw Error("公開日時を指定してください");
  const later = timing.value === "later";
  await change({
    op: "release",
    slug: draft.value.slug,
    revision: draft.value.revision,
    targets: selected.value,
    visibility: scope.value,
    due: later ? new Date(due.value).toISOString() : null,
    fail: fail.value,
  });
  fail.value = "";
  await refresh();
  notify(later ? "公開を予約しました" : "投稿先ごとの結果を確認してください");
}
async function operation(op: string, fields: any) {
  await change({ op, ...fields });
  await refresh();
  notify("更新しました");
}
async function addImage(file?: File) {
  if (!file) return;
  if (!validImage(file.name) || file.size > 5 * 1024 * 1024) {
    error.value = "PNG・JPEG・WebP・GIF（5MB以下）を選んでください";
    return;
  }
  const name = crypto.randomUUID() + "." + file.name.split(".").pop()!.toLowerCase();
  const article = draft.value;
  const reader = new FileReader();
  reader.onload = () => {
    if (view.value !== "editor" || draft.value !== article) return;
    const url = String(reader.result);
    images.value[name] = url;
    imageData.value[name] = url.split(",")[1];
    draft.value.body += "\n\n![" + file.name.replace(/[\[\]]/g, "") + "](/images/" + name + ")\n";
    markEdited();
  };
  reader.readAsDataURL(file);
}
const imageNames = computed(() => [
  ...new Set(
    Array.from(String(draft.value.body || "").matchAll(/\/images\/([\w.-]+)/g), (m) => m[1]),
  ),
]);
const historyStatus: Record<string, string> = {
  ready: "待機中",
  running: "処理中",
  failed: "失敗",
  success: "成功",
  scheduled: "予約中",
  started: "実行済み",
  cancelled: "解除済み",
  preparing: "準備中",
  missing: "原稿が見つかりません",
};
const date = (ms: number) =>
  new Date(ms).toLocaleString("ja-JP", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
let noticeTimer: ReturnType<typeof setTimeout>;
watch(message, () => clearTimeout(noticeTimer), { flush: "sync" });
function notify(text: string) {
  clearTimeout(noticeTimer);
  message.value = text;
  noticeTimer = setTimeout(() => (message.value = ""), 4000);
}
let timer: ReturnType<typeof setInterval>;
function warnUnsaved(event: BeforeUnloadEvent) {
  if (dirty.value) event.preventDefault();
}
onMounted(() => {
  mounted.value = true;
  window.addEventListener("beforeunload", warnUnsaved);
  action(refresh);
  timer = setInterval(() => {
    if (!busy.value && !login.value) refresh().catch(() => {});
  }, 15000);
});
onBeforeUnmount(() => {
  clearInterval(timer);
  clearTimeout(noticeTimer);
  clearTimeout(saveTimer);
  window.removeEventListener("beforeunload", warnUnsaved);
});
function confirmWithdraw(target: Target) {
  if (
    window.confirm(
      target === "site"
        ? "個人サイトへの掲載を終了しますか？"
        : "媒体側で削除済みであることを確認しましたか？",
    )
  )
    action(() => operation("withdraw", { slug: draft.value.slug, target }));
}
function signIn() {
  location.reload();
}
</script>
<template>
  <div class="workspace">
    <WorkspaceNav
      :view="view"
      :section="tab"
      :article="draft.title || ''"
      :local="!!state.local"
      :login="login"
      :ready="ready"
      @navigate="go"
      @section="tab = $event"
    />
    <main>
      <div class="notifications">
        <div v-if="error" class="notice bad">
          <span role="alert">{{ error }}</span>
          <button aria-label="エラー通知を閉じる" @click="error = ''">×</button>
        </div>
        <p v-if="message" role="status" class="notice">{{ message }}</p>
      </div>
      <section v-if="login" class="paper">
        <h1>ワークスペースにログイン</h1>
        <button @click="signIn">Cloudflare Access で再認証</button>
      </section>
      <template v-else>
        <div class="heading" :key="view + tab">
          <div>
            <div class="eyebrow">
              {{ view === "home" ? "OVERVIEW" : view === "list" ? "LIBRARY" : "EDITOR" }}
            </div>
            <h1>
              {{
                view === "home"
                  ? "ダッシュボード"
                  : view === "list"
                    ? "記事一覧"
                    : { 執筆: "記事を編集", 公開: "公開設定", 分析: "記事の分析" }[tab]
              }}
            </h1>
          </div>
          <button v-if="view !== 'editor'" :disabled="!ready" class="primary" @click="edit()">
            ＋ 新規記事</button
          ><button
            v-else
            class="primary"
            :disabled="busy || saving || !dirty || !draft.title.trim() || conflicted"
            @click="save"
          >
            下書き保存
          </button>
        </div>
        <div v-if="view === 'home'" class="overview">
          <section class="feature">
            <div>
              <div class="eyebrow">記事の閲覧数</div>
              <h2 class="big">
                {{
                  ranking.length ? ranking.reduce((n, a) => n + a.total, 0).toLocaleString() : "—"
                }}
                <small>PV</small>
              </h2>
              <span class="feature-meta">直近7日 · 掲載先の観測値を合算</span>
            </div>
            <div class="bars" aria-hidden="true">
              <i
                v-for="d in totals"
                :key="d.day"
                :style="{
                  height: 5 + (90 * d.value) / Math.max(1, ...totals.map((v) => v.value)) + '%',
                }"
              ></i>
            </div>
          </section>
          <div v-if="mounted" class="calendar-column">
            <DateProgress />
            <PublicationCalendar
              :workspace-ready="ready"
              :entries="calendarEntries"
              :article-slugs="state.articles.map((a) => a.slug)"
              @report="writeReport"
              @open="edit($event, '公開')"
            />
          </div>
          <div class="grid">
            <section class="paper">
              <h2>読まれた記事</h2>
              <button
                v-for="(a, i) in ranking.slice(0, 5)"
                :key="a.slug"
                class="item"
                @click="edit(a.slug, '分析')"
              >
                <span><small>{{ i + 1 }}</small> {{ a.meta.title }}</span
                ><strong>{{ a.total }} PV <em v-if="a.partial">一部集計</em></strong>
              </button>
              <p v-if="!ranking.length">計測データがありません。</p>
            </section>
            <section class="paper">
              <h2>公開予定</h2>
              <button class="item" v-for="j in scheduled" :key="j.id" @click="edit(j.slug, '公開')">
                {{ titleOf(j.slug) }} <small>{{ date(j.due) }}</small>
              </button>
              <p v-if="!scheduled.length">予約された記事はありません。</p>
              <h2>公開失敗</h2>
              <button
                class="item"
                v-for="r in failed"
                :key="r.id"
                @click="edit(state.jobs.find((j) => j.id === r.job)?.slug, '公開')"
              >
                {{ titleOf(state.jobs.find((j) => j.id === r.job)?.slug) }} · {{ names[r.target] }}
              </button>
              <p v-if="!failed.length">対応が必要な失敗はありません。</p>
            </section>
            <section class="paper">
              <h2>最近の下書き</h2>
              <button
                class="item"
                v-for="a in state.articles.filter((a) => status(a) !== '公開済み').slice(0, 5)"
                :key="a.slug"
                @click="edit(a.slug)"
              >
                {{ a.meta.title }} <small>{{ status(a) }}</small>
              </button>
            </section>
          </div>
        </div>
        <ArticleLibrary
          v-else-if="view === 'list'"
          :articles="library"
          v-model:search="search"
          v-model:tag="tag"
          v-model:filter="filter"
          @edit="edit($event)"
        />
        <section v-else class="paper screen" :key="tab">
          <template v-if="tab === '執筆'"
            ><label
              >タイトル<input
                v-model="draft.title"
                @input="markEdited"
                placeholder="記事のタイトル" /></label
            ><label
              >タグ（カンマ区切り）<input
                v-model="tagText"
                @input="markEdited"
                placeholder="Vue, Cloudflare"
            /></label>
            <div class="writing">
              <section aria-label="本文エディタ">
                <div class="pane-title">
                  <h2>Markdown</h2>
                  <button @click="fileInput?.click()">画像を追加</button>
                </div>
                <input
                  hidden
                  type="file"
                  ref="fileInput"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  @change="addImage(($event.target as HTMLInputElement).files?.[0])"
                />
                <MarkdownEditor
                  v-model="draft.body"
                  @update:model-value="markEdited"
                  @image="addImage"
                />
              </section>
              <section aria-label="媒体別プレビュー">
                <div class="pane-title">
                  <h2>プレビュー</h2>
                  <select v-model="medium" aria-label="プレビューの媒体">
                    <option v-for="t in targets" :key="t" :value="t">{{ names[t] }}</option>
                  </select>
                </div>
                <Preview
                  :title="draft.title"
                  :body="draft.body"
                  :target="medium"
                  :images="images"
                />
              </section>
            </div>
            <div class="thumbs">
              <img v-for="n in imageNames" :src="images[n] || '/api/image/' + n" :alt="n" /></div
          ></template>
          <template v-if="tab === '公開'"
            ><h2>{{ draft.title || "新規記事" }}</h2>
            <fieldset class="publish-field">
              <legend>投稿先</legend>
              <div class="destination-grid">
                <label
                  v-for="t in targets"
                  :key="t"
                  class="destination"
                  :class="{ chosen: selected.includes(t) }"
                >
                  <input type="checkbox" v-model="selected" :value="t" :aria-label="names[t]" />
                  <span
                    ><strong>{{ names[t] }}</strong
                    ><span class="hint">{{
                      pubs(draft.slug).some((p) => p.target === t)
                        ? "掲載中の記事を更新"
                        : "新規投稿"
                    }}</span></span
                  >
                </label>
              </div>
              <label
                v-if="
                  selected.includes('qiita') && !pubs(draft.slug).some((p) => p.target === 'qiita')
                "
                >Qiita の公開範囲<select v-model="scope">
                  <option value="public">全体公開</option>
                  <option value="limited">限定共有</option>
                </select></label
              >
            </fieldset>
            <fieldset class="publish-field">
              <legend>公開のタイミング</legend>
              <div class="timing">
                <label><input type="radio" v-model="timing" value="now" />今すぐ公開</label
                ><label><input type="radio" v-model="timing" value="later" />予約公開</label>
              </div>
              <label v-if="timing === 'later'"
                >公開日時（端末の現地時間）<input
                  v-model="due"
                  type="datetime-local"
                  aria-label="公開日時"
              /></label>
            </fieldset>
            <div class="release-summary">
              <div>
                <strong>{{
                  selected.length
                    ? selected.map((t) => names[t]).join("・")
                    : "投稿先を選択してください"
                }}</strong>
                <p v-if="dirty || !draft.revision">公開前に下書きを保存してください。</p>
                <p v-else-if="timing === 'later'">
                  {{ due ? date(Date.parse(due)) : "日時を指定してください" }} ·
                  予約時刻の最新保存版を公開
                </p>
                <p v-else>現在の保存版をすぐに公開</p>
              </div>
              <button
                class="primary"
                :disabled="
                  busy ||
                  !selected.length ||
                  dirty ||
                  !draft.revision ||
                  (timing === 'later' && !due)
                "
                @click="action(publish)"
              >
                {{ timing === "now" ? "選択した媒体に公開" : "予約を確定" }}
              </button>
            </div>
            <details v-if="state.local">
              <summary>開発用の失敗テスト</summary>
              <label
                >失敗を再現する投稿先<select v-model="fail">
                  <option value="">なし</option>
                  <option v-for="t in selected" :value="t">{{ names[t] }}</option>
                </select></label
              >
            </details>
            <h2>公開履歴</h2>
            <p v-if="!jobs.length">まだ公開操作はありません。</p>
            <div v-for="j in jobs" :key="j.id" class="history">
              <strong>{{ date(j.due) }}</strong> · {{ historyStatus[j.state] }}
              <button
                v-if="j.state === 'scheduled'"
                @click="action(() => operation('cancel', { id: j.id }))"
              >
                予約解除
              </button>
              <p v-if="j.state === 'scheduled'">
                {{
                  JSON.parse(j.targets)
                    .map((t) => names[t])
                    .join("・")
                }}
              </p>
              <div
                class="result"
                v-for="r in state.results.filter((r) => r.job === j.id)"
                :key="r.id"
              >
                <strong>{{ names[r.target] }}</strong
                ><span class="pill" :data-result="r.status">{{ historyStatus[r.status] }}</span
                >{{ r.error }}
                <button
                  v-if="r.status === 'failed'"
                  @click="action(() => operation('retry', { id: r.id }))"
                >
                  再試行
                </button>
              </div>
            </div>
            <details v-if="pubs(draft.slug).length">
              <summary>掲載を取り下げる</summary>
              <button v-for="p in pubs(draft.slug)" @click="confirmWithdraw(p.target)">
                {{ names[p.target] }} ·
                {{ p.target === "site" ? "掲載終了" : "手動削除の完了を記録" }}
              </button>
            </details></template
          >
          <template v-if="tab === '分析'"
            ><h2>{{ draft.title }} の閲覧推移</h2>
            <p>直近30日 · 最終取得日 {{ lastMetric }} · 未計測は —</p>
            <div class="trend" aria-label="30日間の閲覧推移">
              <span
                v-for="d in series"
                :key="d.day"
                :title="d.day + ' · ' + (d.pv ?? '—')"
                :style="{
                  height: d.pv === null ? '2px' : 3 + (95 * d.pv) / seriesMax + '%',
                  background: d.pv === null ? 'var(--line)' : 'var(--accent)',
                }"
              ></span>
            </div>
            <table>
              <thead>
                <tr>
                  <th>日付 (UTC)</th>
                  <th v-for="t in targets">{{ names[t] }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="day in days(30).reverse()">
                  <td>{{ day }}</td>
                  <td v-for="t in targets">{{ metric(day, t) ?? "—" }}</td>
                </tr>
              </tbody>
            </table></template
          >
        </section></template
      >
    </main>
  </div>
</template>
<style scoped>
.workspace {
  display: grid;
  grid-template-columns: 210px minmax(0, 1fr);
  min-height: 100dvh;
}
main {
  width: 100%;
  max-width: 1520px;
  margin: 0 auto;
  padding: 0 clamp(18px, 3.5vw, 60px);
  min-width: 0;
}
.writing {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
  margin-top: 18px;
}
.pane-title,
.release-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.pane-title {
  min-height: 48px;
  margin-bottom: 8px;
}
.paper .pane-title h2 {
  margin: 0;
}
.pane-title select {
  width: auto;
  font-size: 14px;
}
.publish-field {
  border: 0;
  border-bottom: 1px solid var(--line);
  border-radius: 0;
  margin: 24px 0 0;
  padding: 0 0 20px;
  min-width: 0;
}
.publish-field legend {
  font-size: 17px;
  font-weight: 700;
  margin-bottom: 12px;
}
.destination-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
}
.paper label.destination,
.timing label {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 0;
  cursor: pointer;
}
.destination {
  padding: 14px;
  border: 1px solid var(--line);
  border-radius: 8px;
}
.destination.chosen {
  background: var(--tint);
  border-color: var(--accent-soft);
}
.destination input,
.timing input {
  width: auto;
  accent-color: var(--accent);
}
.hint {
  display: block;
  color: var(--muted);
  font-size: 13px;
  margin-top: 4px;
}
.timing {
  display: flex;
  gap: 24px;
}
.release-summary {
  background: var(--tint);
  border-radius: 8px;
  padding: 16px;
  margin: 20px 0;
}
.release-summary p {
  margin: 6px 0 0;
  font-size: 14px;
}
@media (max-width: 980px) {
  .workspace {
    grid-template-columns: 172px minmax(0, 1fr);
  }
  main {
    padding-inline: 16px;
  }
}
@media (max-width: 800px) {
  .writing {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 720px) {
  .workspace {
    display: block;
  }
  .release-summary {
    align-items: stretch;
    flex-direction: column;
  }
  .destination-grid {
    grid-template-columns: 1fr;
  }
  .paper label.destination {
    padding: 10px;
  }
  .destination .hint {
    display: inline;
    margin-left: 12px;
  }
}

main {
  padding-bottom: 48px;
}
.feature {
  min-height: 175px;
  justify-content: space-between;
}
.feature h2.big {
  font: 700 clamp(36px, 6vw, 64px)/1.1 var(--display);
  letter-spacing: -0.08em;
}
.big small {
  font-size: 16px;
  background: transparent;
  color: var(--muted);
}
.bars {
  display: flex;
  gap: 8px;
  height: 100px;
  width: min(35%, 320px);
  align-items: flex-end;
}
.bars i {
  background: var(--accent);
  flex: 1;
  border-radius: 3px 3px 0 0;
}
.overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(270px, 320px);
  grid-template-areas: "summary calendar" "articles calendar";
  grid-template-rows: auto 1fr;
  gap: 16px;
  align-items: start;
}
.overview .feature {
  grid-area: summary;
}
.calendar-column {
  grid-area: calendar;
  display: grid;
  gap: 16px;
}
.overview .grid {
  grid-area: articles;
  margin: 0;
}
@media (max-width: 1100px) {
  .overview .grid {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 900px) {
  .overview {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "summary" "calendar" "articles";
  }
}
.grid {
  display: grid;
  grid-template-columns: 1.35fr 1fr;
  gap: 16px;
  margin-top: 18px;
}
.grid p,
.history {
  color: var(--muted);
}
.paper h2 {
  font-size: 19px;
  margin: 18px 0 10px;
}
.paper h2:first-child {
  margin-top: 0;
}
.item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  text-align: left;
  width: 100%;
  border: 0;
  border-bottom: 1px solid var(--line);
  padding: 15px 0;
  border-radius: 0;
}
.item strong {
  font-weight: 650;
}
.item em {
  font-size: 12px;
  color: #756240;
}
.controls {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
  margin: 14px 0;
}
.controls input,
.controls select {
  width: auto;
  max-width: 100%;
  font-size: 15px;
}
.notifications {
  position: fixed;
  z-index: 10;
  top: max(12px, env(safe-area-inset-top));
  right: max(12px, env(safe-area-inset-right));
  max-width: min(26rem, calc(100% - 24px));
  display: grid;
  justify-items: end;
  gap: 8px;
  pointer-events: none;
}
.notice {
  margin: 0;
  padding: 10px 14px;
  border: 1px solid var(--line);
  box-shadow: 0 3px 12px rgb(25 38 66 / 14%);
  overflow-wrap: anywhere;
  background: var(--tint);
  border-radius: 6px;
}
.notice.bad {
  display: flex;
  align-items: center;
  gap: 8px;
  background: #ffe6da;
}
.notice button {
  pointer-events: auto;
  padding: 2px 8px;
}
.paper label {
  margin: 12px 0;
}
.paper input:not([type="checkbox"]) {
  font-size: 16px;
  font-weight: 400;
}
.result {
  display: flex;
  gap: 10px;
  align-items: center;
  flex-wrap: wrap;
  margin-top: 10px;
  font-size: 14px;
}
.result [data-result="success"] {
  background: #e1f1df;
  color: #365d3c;
}
.result [data-result="failed"] {
  background: #ffe6da;
  color: #8c4032;
}
.history,
details {
  padding: 12px 0;
  border-bottom: 1px solid var(--line);
}
summary {
  cursor: pointer;
}
.thumbs img {
  height: 50px;
  margin: 8px 8px 0 0;
}
.trend {
  height: 110px;
  display: flex;
  gap: 3px;
  align-items: flex-end;
  margin: 14px 0;
}
.trend span {
  flex: 1;
  border-radius: 2px;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: left;
}
th,
td {
  padding: 7px;
  border-bottom: 1px solid var(--line);
  font-size: 14px;
}
button:disabled {
  cursor: not-allowed;
}
@media (max-width: 700px) {
  .grid {
    grid-template-columns: 1fr;
  }
  .paper {
    padding: 15px;
  }
  .item {
    align-items: flex-start;
  }
  .bars {
    gap: 4px;
  }
}
</style>
