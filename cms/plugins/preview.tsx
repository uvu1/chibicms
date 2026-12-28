import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import { convert, pack, names, targets, type Target } from "../../shared/articles";

export default function Preview({
  body,
  meta,
  accountId,
}: {
  body: string;
  meta: Record<string, unknown>;
  accountId: string;
}) {
  const [target, select] = useState<Target>("site");
  const [html, render] = useState("");
  useEffect(() => {
    let active = true;
    render("");
    async function preview() {
      const engine = await import("@ox-content/wasm");
      await engine.default();
      const options = new engine.WasmParserOptions();
      options.gfm = options.tables = options.sanitize = true;
      const result = convert(
        pack(meta, body),
        target,
        (name) =>
          `/api/plugins/chibi/image?owner=uvu1&repo=articles&branch=drafts&name=${name}&account=${encodeURIComponent(accountId)}`,
      );
      // parseAndRender takes ownership of the wasm options.
      const safe = DOMPurify.sanitize(engine.parseAndRender(result.body, options).html);
      if (active) render(safe);
    }
    preview().catch(() => {
      if (active) render("プレビューを表示できませんでした");
    });
    return () => {
      active = false;
    };
  }, [target, meta, body, accountId]);
  return (
    <details>
      <summary>媒体別プレビュー</summary>
      {targets.map((t) => (
        <button type="button" key={t} aria-pressed={target === t} onClick={() => select(t)}>
          【{names[t]}】
        </button>
      ))}
      <article dangerouslySetInnerHTML={{ __html: html }} />
    </details>
  );
}
