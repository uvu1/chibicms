import { useEffect, useState } from "react";
import { days, names, targets, type Target } from "../../shared/articles";
import type { CalendarEvent } from "../../shared/calendar";
import { includesDay, midnight, participantDraft, tokyoDay } from "./tokyo";
import Preview from "./preview.tsx";

interface Article {
  slug: string;
  revision: string;
  meta: { title: string; topics?: string[] };
  body: string;
}
interface State {
  articles: Article[];
  jobs: { id: string; slug: string; due: number; state: string; targets: string }[];
  results: { id: string; job: string; target: Target; status: string; error?: string }[];
  publications: { slug: string; target: Target; external: string; revision: string }[];
  metrics: { day: string; slug: string; target: Target; views: number | null }[];
}
const collection = "/github/uvu1/articles/drafts/collection/articles";
const edit = (slug: string) => `${collection}/entry/articles/${slug}.md`;
const today = () => tokyoDay(Date.now());
const monthStart = (day: string, offset: number) => {
  const date = new Date(day.slice(0, 7) + "-01T00:00:00Z");
  date.setUTCMonth(date.getUTCMonth() + offset);
  return date.toISOString().slice(0, 10);
};
export const endpoint = (route: string) =>
  `/api/plugins/chibi/${route}?owner=uvu1&repo=articles&branch=drafts`;

export default function Dashboard({ accountId }: { accountId: string }) {
  const [day, select] = useState(today);
  const [events, show] = useState<CalendarEvent[]>([]);
  const [state, load] = useState<State>();
  const [slug, open] = useState(new URLSearchParams(location.search).get("chibi"));
  const [error, warn] = useState("");
  const [filter, search] = useState("");
  const [busy, lock] = useState(false);
  const [version, refresh] = useState(0);
  const start = monthStart(day, 0),
    end = monthStart(day, 1);
  const dates = Array.from({ length: (midnight(end) - midnight(start)) / 86400000 }, (_, i) =>
    tokyoDay(midnight(start) + i * 86400000),
  );
  const headers = { "x-pagescms-account": accountId };
  useEffect(() => {
    let current = true;
    fetch(endpoint("state"), { headers })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const value = (await r.json()) as State;
        if (current) load(value);
      })
      .catch(() => {
        if (current) warn("記事を取得できません。接続設定と管理権限を確認してください。");
      });
    return () => {
      current = false;
    };
  }, [accountId, version]);
  useEffect(() => {
    let current = true;
    show([]);
    fetch(
      endpoint("calendar") +
        `&start=${new Date(midnight(start)).toISOString()}&end=${new Date(midnight(end)).toISOString()}`,
      { headers },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = (await r.json()) as { events: CalendarEvent[] };
        if (current) show(data.events);
      })
      .catch(() => {
        if (current) warn("予定を取得できませんでした");
      });
    return () => {
      current = false;
    };
  }, [accountId, start, end, version]);
  async function change(body: object, redirect?: string) {
    if (busy) return;
    lock(true);
    warn("");
    try {
      const r = await fetch(endpoint("change"), {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!r.ok)
        throw Error(((await r.json()) as { error?: string }).error || "保存できませんでした");
      if (redirect) location.assign(redirect);
    } catch (e) {
      warn(e instanceof Error ? e.message : "通信に失敗しました");
    } finally {
      lock(false);
      refresh((v) => v + 1);
    }
  }
  const article = state?.articles.find((a) => a.slug === slug);
  const week = days(7);
  const ranking = state?.articles
    .map((a) => ({
      ...a,
      views: state.metrics
        .filter((m) => m.slug === a.slug && week.includes(m.day) && m.views !== null)
        .map((m) => m.views!),
    }))
    .filter((a) => a.views.length)
    .map((a) => ({ ...a, count: a.views.reduce((x, y) => x + y, 0) }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);
  return (
    <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">
        執筆ダッシュボード ·{" "}
        <a className="underline" href={collection}>
          下書き一覧
        </a>{" "}
        · <a href="/github/uvu1/articles/drafts/collection/compose/new">新規記事</a>
      </h2>
      <button
        onClick={() => {
          warn("");
          refresh((v) => v + 1);
        }}
      >
        再読み込み
      </button>
      {error && <p role="alert">{error}</p>}
      <div className="grid gap-5 md:grid-cols-2">
        <div>
          <div className="flex justify-between">
            <button onClick={() => select(monthStart(day, -1))}>前月</button>
            {day.slice(0, 7)}（日本時間）<button onClick={() => select(end)}>翌月</button>
          </div>
          <div className="grid grid-cols-7 text-center">
            {[..."日月火水木金土"].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {dates.map((d, i) => (
              <button
                key={d}
                style={{
                  gridColumnStart: i ? undefined : new Date(d).getUTCDay() + 1,
                  border: d === day ? "1px solid" : "",
                }}
                onClick={() => select(d)}
              >
                {i + 1}
                {events.some((e) => includesDay(e, d)) && "•"}
              </button>
            ))}
          </div>
          <h3>{day} の予定</h3>
          {events
            .filter((e) => includesDay(e, day))
            .map((e) => (
              <p key={e.slug}>
                {e.title}　
                {state?.articles.some((a) => a.slug === e.slug) ? (
                  <a href={edit(e.slug)}>参加記事を開く</a>
                ) : (
                  <button
                    disabled={!state || busy}
                    onClick={() => change(participantDraft(e), edit(e.slug))}
                  >
                    参加記事を書く
                  </button>
                )}
              </p>
            ))}
        </div>
        <div>
          <h3>最近の下書き</h3>
          <input
            placeholder="タイトル・タグ・slug で検索"
            value={filter}
            onChange={(e) => search(e.target.value)}
          />
          {state?.articles
            .filter((a) =>
              [a.slug, a.meta.title, ...(a.meta.topics ?? [])]
                .join(" ")
                .toLowerCase()
                .includes(filter.toLowerCase()),
            )
            .slice(0, filter ? undefined : 5)
            .map((a) => (
              <div key={a.slug}>
                <a href={edit(a.slug)}>{a.meta.title}</a>{" "}
                <button onClick={() => open(a.slug)}>公開・分析</button>
              </div>
            ))}
          <h3>週間ランキング（取得分）</h3>
          {ranking?.map((a) => (
            <div key={a.slug}>
              <button onClick={() => open(a.slug)}>
                {a.meta.title} · {a.count} PV
              </button>
            </div>
          ))}
        </div>
      </div>
      {state?.jobs
        .filter((j) => j.state === "scheduled")
        .map((j) => (
          <p key={j.id}>
            予約 {new Date(j.due).toLocaleString("ja-JP", { timeZone: "Asia/Tokyo" })} JST ·{" "}
            {j.slug} {j.targets}{" "}
            <button disabled={busy} onClick={() => change({ op: "cancel", id: j.id })}>
              予約解除
            </button>
          </p>
        ))}
      {state?.results
        .filter(
          (r) => r.status === "failed" || state.jobs.some((j) => j.id === r.job && j.slug === slug),
        )
        .map((r) => (
          <p key={r.id}>
            {state.jobs.find((j) => j.id === r.job)?.slug} · {names[r.target]} {r.status} {r.error}{" "}
            {r.status === "failed" && (
              <button disabled={busy} onClick={() => change({ op: "retry", id: r.id })}>
                同じ版で再試行
              </button>
            )}
          </p>
        ))}
      {article && state && (
        <form
          key={article.slug}
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const due = data.get("due");
            const selected = data.getAll("targets");
            if (
              selected.length &&
              confirm(
                `${article.meta.title} を ${selected.join(", ")} に${due ? "予約" : "公開"}しますか？`,
              )
            )
              change({
                op: "release",
                slug,
                revision: article.revision,
                targets: selected,
                due: due ? due + ":00+09:00" : undefined,
                visibility: data.get("visibility"),
              });
          }}
        >
          <h3>
            {article.meta.title} · 保存版 {article.revision.slice(0, 8)}
          </h3>
          <Preview {...article} accountId={accountId} />
          {targets.map((t) => {
            const pub = state.publications.find((p) => p.slug === slug && p.target === t);
            return (
              <div key={t}>
                <label>
                  <input type="checkbox" name="targets" value={t} /> {names[t]} ·{" "}
                  {pub
                    ? `${pub.external}（${pub.revision === article.revision ? "反映済み" : "未反映変更あり"}）`
                    : "未公開"}
                </label>
              </div>
            );
          })}
          <label>
            <input name="visibility" type="checkbox" value="limited" /> Qiita 初回限定共有
          </label>
          <div>
            予約日時（日本時間・空欄なら即時） <input type="datetime-local" name="due" />
          </div>
          <button type="submit" disabled={busy}>
            公開・予約を確認
          </button>
          <details>
            <summary>過去30日（UTC・未取得は —）</summary>
            {days(30)
              .reverse()
              .map((d) => (
                <p key={d}>
                  {d}{" "}
                  {targets
                    .map(
                      (t) =>
                        names[t] +
                        ": " +
                        (state.metrics.find((m) => m.day === d && m.slug === slug && m.target === t)
                          ?.views ?? "—"),
                    )
                    .join(" / ")}
                </p>
              ))}
          </details>
        </form>
      )}
    </section>
  );
}
