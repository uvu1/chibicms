import { useEffect, useState } from "react";
import { days, names, targets, type Target } from "../../shared/articles";
import type { CalendarEvent } from "../../shared/calendar";
import { includesDay, midnight, participantDraft, tokyoDay } from "./tokyo";
import Preview from "./preview.tsx";
import { collection } from "./project";
import "./dashboard.css";

const time = new Intl.DateTimeFormat("ja-JP", {
  timeZone: "Asia/Tokyo",
  hour: "2-digit",
  minute: "2-digit",
});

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
  const [calendarStatus, status] = useState("予定を読み込み中…");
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
    status("予定を読み込み中…");
    fetch(
      endpoint("calendar") +
        `&start=${new Date(midnight(start)).toISOString()}&end=${new Date(midnight(end)).toISOString()}`,
      { headers },
    )
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = (await r.json()) as { events: CalendarEvent[] };
        if (current) {
          show(data.events);
          status("");
        }
      })
      .catch(() => {
        if (current) status("予定を取得できませんでした。再読み込みしてください。");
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
  const agenda = events
    .filter((e) => includesDay(e, day))
    .sort(
      (a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start),
    );
  const query = filter.trim().toLowerCase();
  const drafts = state?.articles
    .filter((a) =>
      [a.slug, a.meta.title, ...(a.meta.topics ?? [])].join(" ").toLowerCase().includes(query),
    )
    .slice(0, query ? undefined : 5);
  useEffect(() => {
    if (article) document.getElementById("chibi-release")?.scrollIntoView({ block: "nearest" });
  }, [article?.slug]);
  return (
    <section className="chibi-desk" aria-label="執筆ダッシュボード">
      <div className="cd-row">
        <h2>執筆ダッシュボード</h2>
        <a className="cd-action cd-primary" href={`${collection}/new`}>
          ＋ 新規記事
        </a>
        <button
          onClick={() => {
            warn("");
            refresh((v) => v + 1);
          }}
        >
          再読み込み
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      <div className="cd-planner">
        <div>
          <div className="cd-row">
            <h3>
              {day.slice(0, 4)}年{Number(day.slice(5, 7))}月
            </h3>
            <button aria-label="前月" onClick={() => select(monthStart(day, -1))}>
              ‹
            </button>
            <button onClick={() => select(today())}>今日</button>
            <button aria-label="翌月" onClick={() => select(end)}>
              ›
            </button>
          </div>
          <div className="cd-days">
            {[..."日月火水木金土"].map((d) => (
              <span key={d}>{d}</span>
            ))}
            {dates.map((d, i) => (
              <button
                key={d}
                style={{
                  gridColumnStart: i ? undefined : new Date(d).getUTCDay() + 1,
                }}
                aria-label={`${d}${events.some((e) => includesDay(e, d)) ? " 予定あり" : ""}`}
                aria-current={d === today() ? "date" : undefined}
                aria-pressed={d === day}
                onClick={() => select(d)}
              >
                {i + 1}
                {events.some((e) => includesDay(e, d)) && <i />}
              </button>
            ))}
          </div>
        </div>
        <div aria-live="polite">
          <div className="cd-row">
            <h3>
              {new Date(day).toLocaleDateString("ja-JP", {
                month: "long",
                day: "numeric",
                weekday: "short",
                timeZone: "Asia/Tokyo",
              })}
              の予定
            </h3>
            <small>日本時間</small>
          </div>
          {!agenda.length && (
            <p className="cd-empty">{calendarStatus || "この日の予定はありません"}</p>
          )}
          {agenda.map((e) => (
            <div className="cd-event" key={e.slug}>
              <small>
                {e.allDay
                  ? "終日"
                  : `${Date.parse(e.start) < midnight(day) ? "前日から" : time.format(new Date(e.start))} 〜 ${Date.parse(e.end) > midnight(day) + 86400000 ? "翌日へ" : time.format(new Date(e.end))}`}
              </small>
              <strong>{e.title}</strong>
              {state?.articles.some((a) => a.slug === e.slug) ? (
                <a className="cd-action" href={edit(e.slug)}>
                  参加記事を開く
                </a>
              ) : (
                <button
                  disabled={!state || busy}
                  onClick={() => change(participantDraft(e), edit(e.slug))}
                >
                  参加記事を書く
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
      <div>
        <div className="cd-row">
          <h3>{query ? "検索結果" : "最近の下書き"}</h3>
          <a href={collection}>下書き一覧 →</a>
        </div>
        <input
          type="search"
          aria-label="下書きを検索"
          placeholder="タイトル・タグ・slug で検索"
          value={filter}
          onChange={(e) => search(e.target.value)}
        />
        {!drafts?.length && (
          <p className="cd-empty">
            {state
              ? query
                ? "一致する下書きはありません"
                : "まだ下書きはありません"
              : error
                ? ""
                : "読み込み中…"}
          </p>
        )}
        {drafts?.map((a) => (
          <div className="cd-draft" key={a.slug}>
            <a href={edit(a.slug)}>
              {a.meta.title}
              <small>{a.meta.topics?.map((t) => "#" + t).join(" ") || a.slug}</small>
            </a>
            <button
              aria-expanded={slug === a.slug}
              onClick={() => open(slug === a.slug ? null : a.slug)}
            >
              公開・分析
            </button>
          </div>
        ))}
      </div>
      {!!ranking?.length && (
        <details>
          <summary>週間ランキング</summary>
          {ranking?.map((a) => (
            <div key={a.slug}>
              <button onClick={() => open(a.slug)}>
                {a.meta.title} · {a.count} PV
              </button>
            </div>
          ))}
        </details>
      )}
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
          id="chibi-release"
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
          <div className="cd-row">
            <h3>
              {article.meta.title}
              <small>保存版 {article.revision.slice(0, 8)}</small>
            </h3>
            <button type="button" onClick={() => open(null)}>
              閉じる
            </button>
          </div>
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
          <button className="cd-primary" type="submit" disabled={busy}>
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
