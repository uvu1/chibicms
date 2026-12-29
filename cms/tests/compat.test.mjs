import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { publicationPlan } from "../../delivery/publisher.ts";
import { unpack } from "../../shared/articles.ts";
import { participantDraft, includesDay } from "../plugins/tokyo.ts";
import { formSave, migrate, normalize, schema } from "../tools/articles.ts";

test("配信先は記事単位、公開ブランチだけに限定", () => {
  const item = { slug: "test-article-id", external: "legacy", source: "source" };
  assert.equal(publicationPlan({ ...item, target: "site" }).branch, "main");
  assert.equal(publicationPlan({ ...item, target: "zenn" }).branch, "zenn-published");
  assert.equal(publicationPlan({ ...item, target: "qiita" }).file, "public/test-article-id.md");
  assert.throws(() => publicationPlan({ ...item, target: "drafts" }));
  for (const target of ["site", "qiita", "zenn"]) {
    for (const slug of ["", "x".repeat(51), "../file", "BAD"])
      assert.throws(() => publicationPlan({ ...item, slug, target }));
    for (const slug of ["a", "sample-2026", "a".repeat(12), "a".repeat(50)]) {
      const plan = () => publicationPlan({ ...item, slug, target });
      if (target === "zenn" && slug.length < 12) assert.throws(plan);
      else assert.doesNotThrow(plan);
    }
  }
});

test("新規・既存とも標準フォームで本文とタグを編集", () => {
  assert.equal(schema.path, "articles");
  assert.equal(schema.fields.find((f) => f.name === "body").options.format, "markdown");
  assert.equal(schema.fields.find((f) => f.name === "topics").list.max, 5);
  assert.notEqual(schema.operations.create, false);
});
const source = `---
title: '記事'
siteSlug: old
article_slug: external
topics: [ts]
date: '2026-01-01'
published: true
qiita: {id: abc}
---

:::message
日本語\x20\x20
:::
@[card](https://example.org)
\`\`\`md
---
\`\`\`
![](/images/a.png)
`;
test("一括変換後の通常編集は指定フィールドだけを変更", () => {
  const before = unpack(source);
  const normalized = normalize(source);
  assert.equal(formSave(normalized), normalized);
  const body = before.body.slice(1) + "\n追記";
  const saved = formSave(normalized, { title: "更新", topics: ["ts", "vue"], body });
  assert.deepEqual(unpack(saved), {
    meta: { ...before.meta, title: "更新", topics: ["ts", "vue"] },
    body,
  });
  assert.equal(formSave(saved), saved);
});
test("全件検証後にだけパッチを出力し、適用後に差分が残らない", (t) => {
  const root = mkdtempSync(join(tmpdir(), "articles-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, "articles"),
    file = join(dir, "sample-article.md"),
    patch = join(root, "drafts.patch");
  mkdirSync(dir);
  writeFileSync(file, source);
  const invalid = join(dir, "another-article.md");
  writeFileSync(invalid, "invalid");
  assert.throws(() => migrate(dir, patch));
  assert.equal(existsSync(patch), false);
  rmSync(invalid);
  assert.deepEqual(migrate(dir, patch), { total: 1, changed: 1 });
  assert.equal(readFileSync(file, "utf8"), source);
  assert.throws(() => migrate(dir, patch), { code: "EEXIST" });
  execFileSync("git", ["apply", patch], { cwd: root });
  assert.equal(readFileSync(file, "utf8"), normalize(source));
  assert.deepEqual(migrate(dir), { total: 1, changed: 0 });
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
