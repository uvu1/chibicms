import { useEffect, useState } from "react";
import DOMPurify from "dompurify";
import { convert, pack, names, targets, type Target } from "../../shared/articles";
import "./markdown.css";

type Props = { body: string; meta: Record<string, unknown>; accountId: string };
let parser: Promise<typeof import("@ox-content/wasm")> | undefined;
async function renderMarkdown({ body, meta, accountId }: Props, target: Target) {
  const engine = await (parser ??= import("@ox-content/wasm").then(async (m) => {
    await m.default();
    return m;
  }));
  const result = convert(
    pack(meta, body),
    target,
    (name) =>
      `/api/plugins/chibi/image?owner=uvu1&repo=articles&branch=drafts&name=${encodeURIComponent(name)}&account=${encodeURIComponent(accountId)}`,
  );
  const options = new engine.WasmParserOptions();
  options.gfm = options.tables = options.sanitize = true;
  const html = engine.parseAndRender(result.body, options).html;
  const template = document.createElement("template");
  template.innerHTML = DOMPurify.sanitize(html, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form", "video", "audio", "source"],
    FORBID_ATTR: ["style", "srcset", "autofocus"],
  });
  // Typing a URL must not contact a third party or other application routes.
  for (const img of template.content.querySelectorAll("img")) {
    if (!img.getAttribute("src")?.startsWith("/api/plugins/chibi/image?"))
      img.replaceWith(document.createTextNode(img.alt || "外部画像"));
  }
  return template.innerHTML;
}
export function Markdown({ body, meta, accountId, target }: { target: Target } & Props) {
  const [html, render] = useState("");
  useEffect(() => {
    let active = true;
    const timer = setTimeout(() => {
      renderMarkdown({ body, meta, accountId }, target)
        .then((value) => {
          if (active) render(value);
        })
        .catch(() => {
          if (active) render("プレビューを表示できませんでした");
        });
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [body, meta, accountId, target]);
  return (
    <article
      className="chibi-markdown"
      onClick={(e) => {
        if ((e.target as Element).closest("a")) e.preventDefault();
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
export default function Preview(props: Props) {
  const [target, select] = useState<Target>("site");
  return (
    <details>
      <summary>媒体別プレビュー</summary>
      {targets.map((t) => (
        <button type="button" key={t} aria-pressed={target === t} onClick={() => select(t)}>
          【{names[t]}】
        </button>
      ))}
      <Markdown {...props} target={target} />
    </details>
  );
}
