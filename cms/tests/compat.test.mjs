import { test } from "node:test";
import { isDeepStrictEqual } from "node:util";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { build } from "esbuild";
import { publicationPlan } from "../../delivery/publisher.ts";
import { unpack } from "../../shared/articles.ts";
import { participantDraft, includesDay } from "../plugins/tokyo.ts";

test("配信先は記事単位、公開ブランチだけに限定", () => {
  const item = { slug: "test-article-id", external: "legacy", source: "source" };
  assert.equal(publicationPlan({ ...item, target: "site" }).branch, "main");
  assert.equal(publicationPlan({ ...item, target: "zenn" }).branch, "zenn-published");
  assert.equal(publicationPlan({ ...item, target: "qiita" }).file, "public/test-article-id.md");
  assert.throws(() => publicationPlan({ ...item, target: "drafts" }));
});

// Use the pinned release's real parser and deployment schema, not a YAML facsimile.
const src = resolve("node_modules/pagescms/src");
const bundle = await build({
  stdin: {
    contents: `export {validateConfigurationSource} from '#/shared/configuration-source'; export * from '#/shared/content-serialization'; export {parseEntryUpdate} from '#/shared/requests/entry-write'`,
    resolveDir: process.cwd(),
  },
  alias: { "#": src, "#pagescms/deployment/client": src + "/deployment/default/client.ts" },
  bundle: true,
  platform: "node",
  write: false,
  format: "cjs",
});
const mod = { exports: {} };
const { createRequire } = await import("node:module");
new Function("module", "exports", "require", bundle.outputFiles[0].text)(
  mod,
  mod.exports,
  createRequire(import.meta.url),
);
const { validateConfigurationSource, parseContent, serializeContent } = mod.exports;

test("drafts 設定を Pages CMS のスキーマで検証", () => {
  const yaml = readFileSync("../config/articles/.pages.yml", "utf8");
  const { diagnostics, configuration } = validateConfigurationSource(yaml);
  assert.deepEqual(diagnostics, []);
  const raw = configuration.content.find((c) => c.name === "articles");
  assert.equal(raw.fields, undefined);
  assert.equal(raw.format, "code");
});
function raw(source) {
  return mod.exports.parseEntryUpdate({
    owner: "uvu1",
    repo: "articles",
    branch: "drafts",
    name: "articles",
    path: "articles/article-12345.md",
    source,
    sha: "rev",
  }).source;
}
test("Raw 更新はコメント、CRLF、末尾空白、先頭空行を保持", () => {
  const source = '---\r\ntitle: "日本語" # note\r\n---\r\n\r\n:::message\r\n本文  \r\n:::\r\n';
  assert.equal(raw(source), source);
});
test("Zenn 記法、コード、画像、未知のメタデータを保持", () => {
  const source =
    "---\ntitle: 記事\nsiteSlug: old\ntopics: [ts]\nqiita: {id: abc}\n---\n:::message\n日本語  \n:::\n@[card](https://example.org)\n```md\n---\n```\n![](/images/a.png)\n";
  const doc = parseContent(source);
  doc.title = "更新";
  const updated = unpack(serializeContent(doc, { originalSource: source }));
  const before = unpack(source);
  assert.deepEqual(updated, { ...before, meta: { ...before.meta, title: "更新" } });
});
test("日本時間・終了境界・タイトル中の会議URL・同じ予定の安定したキー", () => {
  const event = {
    title: "勉強会 https://meet.google.com/secret",
    slug: "event-0123456789",
    start: "2026-12-31T15:00:00Z",
    end: "2027-01-02T15:00:00Z",
    allDay: false,
  };
  assert.equal(includesDay(event, "2026-12-31"), false);
  assert.equal(includesDay(event, "2027-01-02"), true);
  assert.equal(includesDay(event, "2027-01-03"), false);
  assert.equal(
    includesDay({ ...event, allDay: true, start: "2027-01-01", end: "2027-01-03" }, "2027-01-03"),
    false,
  );
  const draft = participantDraft(event);
  assert.match(draft.body, /2027年1月1日/);
  assert.equal(draft.title, "勉強会 参加記");
  assert.equal(draft.slug, event.slug);
  assert.equal(draft.revision, "");
});
if (process.env.ARTICLES_DIR)
  test("既存原稿の非破壊監査", (t) => {
    let changed = 0,
      leading = 0;
    const files = readdirSync(process.env.ARTICLES_DIR).filter((f) => f.endsWith(".md"));
    assert.ok(files.length);
    for (const file of files) {
      const source = readFileSync(resolve(process.env.ARTICLES_DIR, file), "utf8");
      assert.ok(raw(source) === source, "Raw request changed source");
      const output = serializeContent(parseContent(source), { originalSource: source });
      const before = unpack(source),
        after = unpack(output);
      if (source !== output) changed++;
      if (before.body !== after.body) leading++;
      assert.ok(before.body === after.body || before.body.replace(/^\r?\n/, "") === after.body);
      assert.ok(isDeepStrictEqual(before.meta, after.meta), "Frontmatter changed");
    }
    t.diagnostic(`${files.length} 件、書式差分 ${changed} 件、本文先頭空行の差分 ${leading} 件`);
    if (process.env.STRICT_ROUNDTRIP) assert.equal(changed, 0);
  });
