import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { endpoint, Release, type State } from "./dashboard";
import { Markdown } from "./preview";
import { validSlug } from "../../delivery/publisher";

type Props = {
  owner: string;
  repo: string;
  branch: string;
  accountId: string;
  name: string;
  file: string;
  revision?: string;
  raw?: boolean;
  panel: HTMLElement | null;
  bindings: { target: string; value: string }[];
  renderPageActions: (options: {
    preview: { label: string; open: boolean; toggle: () => void };
  }) => ReactNode;
};

function PublishDialog({
  slug,
  revision,
  accountId,
  close,
}: {
  slug: string;
  revision: string;
  accountId: string;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, load] = useState<State>();
  const [error, warn] = useState("");
  const [busy, lock] = useState(false);
  const [result, finish] = useState("");
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    const controller = new AbortController();
    fetch(endpoint("state"), {
      headers: { "x-pagescms-account": accountId },
      signal: controller.signal,
      cache: "no-store",
    })
      .then(async (r) => {
        if (!r.ok) throw Error();
        const data = (await r.json()) as State;
        if (!controller.signal.aborted) load(data);
      })
      .catch(() => {
        if (!controller.signal.aborted)
          warn("保存版の取得に失敗しました。閉じてもう一度お試しください。");
      });
    return () => {
      controller.abort();
      dialog.close();
    };
  }, [accountId]);
  async function change(body: object) {
    if (busy || result) return;
    lock(true);
    warn("");
    try {
      const r = await fetch(endpoint("change"), {
        method: "POST",
        headers: { "x-pagescms-account": accountId, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await r.json()) as { error?: string; id?: string };
      if (!r.ok || !data.id)
        throw Error(data.error || "受付を確認できません。Overview で状況をご確認ください。");
      finish(
        "due" in body && body.due
          ? "公開を予約しました。"
          : "公開を受け付けました。配信結果は Overview で確認できます。",
      );
    } catch (e) {
      warn(e instanceof Error ? e.message : "公開の受付状況を確認してください。");
    } finally {
      lock(false);
    }
  }
  const article = state?.articles.find((a) => a.slug === slug);
  const ready = state && article && article.revision === revision;
  return (
    <dialog
      className="chibi-dialog"
      ref={ref}
      aria-label="保存版を公開"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="chibi-desk">
        {error && <p role="alert">{error}</p>}
        {result ? (
          <p role="status">{result}</p>
        ) : ready ? (
          <Release {...{ state, article, change, busy, close }} />
        ) : state ? (
          <p role="alert">
            編集画面と最新の保存版が一致しません。変更を保存してから再度開いてください。
          </p>
        ) : (
          !error && <p>保存版を確認中…</p>
        )}
        {(!ready || result) && (
          <button type="button" onClick={close}>
            閉じる
          </button>
        )}
      </div>
    </dialog>
  );
}

export default function Entry({
  name,
  file,
  owner,
  repo,
  branch,
  revision,
  accountId,
  raw,
  panel,
  bindings,
  renderPageActions,
}: Props) {
  const [visible, toggle] = useState(() => matchMedia("(min-width: 64rem)").matches);
  const [publishing, show] = useState(false);
  const title = bindings.find((b) => b.target === "#chibi-title")?.value ?? "";
  const body = bindings.find((b) => b.target === "#chibi-body")?.value;
  const meta = useMemo(() => ({ title }), [title]);
  if (name !== "articles" || owner !== "uvu1" || repo !== "articles" || branch !== "drafts")
    return null;
  const stem = /^(?:articles\/)?([^/]+)\.md$/.exec(file)?.[1];
  const slug = stem && validSlug(stem) ? stem : undefined;
  const live = !raw && body !== undefined;
  return (
    <>
      {live &&
        renderPageActions({
          preview: { label: "プレビュー", open: visible, toggle: () => toggle((v) => !v) },
        })}
      {live &&
        visible &&
        panel &&
        createPortal(
          <section className="chibi-live" aria-label="入力中のプレビュー">
            <header>入力中のプレビュー · uvu1.me</header>
            <h1>{title || "無題"}</h1>
            <Markdown body={body} meta={meta} accountId={accountId} target="site" />
          </section>,
          panel,
        )}
      <button
        className="chibi-publish"
        type="button"
        disabled={!slug || !revision}
        title={
          !revision
            ? "保存後に公開できます"
            : !slug
              ? "記事ファイル名を確認してください"
              : "保存済みの版を確認して公開"
        }
        onClick={() => show(true)}
      >
        公開する
      </button>
      {publishing &&
        slug &&
        revision &&
        createPortal(
          <PublishDialog
            key={revision}
            {...{ slug, revision, accountId }}
            close={() => show(false)}
          />,
          document.body,
        )}
    </>
  );
}
