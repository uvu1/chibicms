import { parse, stringify } from "yaml";
import { parser } from "@lezer/markdown";

export const targets = ["site", "zenn", "qiita"] as const;
export type Target = (typeof targets)[number];
export const names = { site: "uvu1.me", zenn: "Zenn", qiita: "Qiita" };
export { validSlug, validZennSlug } from "../delivery/publisher.ts";
export const zennSlugMessage = "Zenn への公開には拡張子を除いて12〜50文字のファイル名が必要です。";
export const validImage = (s: string) => /^[a-zA-Z0-9_.-]+\.(png|jpe?g|webp|gif)$/i.test(s);
export function unpack(source: string) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(source);
  if (!match) throw new Error("記事の front matter がありません");
  return { meta: parse(match[1]) || {}, body: source.slice(match[0].length) };
}
export function pack(meta: Record<string, unknown>, body: string) {
  return "---\n" + stringify(meta).trimEnd() + "\n---\n" + body;
}
export function convert(
  source: string,
  target: Target,
  imageUrl: (name: string) => string,
  qiita: Record<string, unknown> = {},
) {
  const { meta, body } = unpack(source);
  const changes: { from: number; to: number; value: string }[] = [];
  const images = new Set<string>(),
    warnings = new Set<string>();
  parser.parse(body).iterate({
    enter(node) {
      if (["FencedCode", "InlineCode", "CodeBlock"].includes(node.name)) return false;
      const value = body.slice(node.from, node.to);
      if (node.name === "URL" && value.startsWith("/images/")) {
        const name = value.slice(8);
        if (validImage(name)) {
          images.add(name);
          changes.push({ from: node.from, to: node.to, value: imageUrl(name) });
        }
      }
      if (node.name === "Paragraph" && target !== "zenn") {
        const embed = /^@\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(value);
        if (embed) {
          changes.push({
            from: node.from,
            to: node.to,
            value: "[" + embed[1] + "](" + embed[2] + ")",
          });
          warnings.add("埋め込みをリンクに変換しました");
          return false;
        }
      }
    },
  });
  let text = body;
  for (const change of changes.reverse())
    text = text.slice(0, change.from) + change.value + text.slice(change.to);
  const topics = meta.topics ?? meta.tags ?? [];
  const headers =
    target === "qiita"
      ? {
          title: meta.title,
          tags: topics,
          private: false,
          slide: false,
          updated_at: null,
          id: null,
          organization_url_name: null,
          ...qiita,
        }
      : target === "zenn"
        ? {
            title: meta.title,
            emoji: meta.emoji || "📝",
            type: meta.type || "tech",
            topics,
            published: true,
          }
        : { ...meta, draft: false };
  return { source: pack(headers, text), body: text, images: [...images], warnings: [...warnings] };
}
export function dayKey(date = Date.now()) {
  return new Date(date).toISOString().slice(0, 10);
}
export function days(count: number, end = Date.now() - 86400000) {
  return Array.from({ length: count }, (_, i) => dayKey(end - (count - i - 1) * 86400000));
}
