import { test } from "node:test";
import assert from "node:assert/strict";
import { pack, unpack, convert, days } from "../shared/articles.ts";
test("媒体固有の埋め込みを変換し、コード例と元原稿を保持する", () => {
  const body =
    "@[card](https://example.com)\n\n![test](/images/test.png)\n\n```md\n![test](/images/other.png)\n```";
  const source = pack({ title: "原稿", topics: ["Vue"], siteSlug: "original" }, body);
  const qiita = convert(source, "qiita", (n) => "https://media.example/" + n, {
    id: "remote-id",
    private: true,
  });
  assert.deepEqual(qiita.images, ["test.png"]);
  assert.match(qiita.body, /\[card\]\(https:/);
  assert.ok(qiita.body.includes("/images/other.png"));
  assert.equal(unpack(qiita.source).meta.id, "remote-id");
  assert.equal(unpack(source).body, body);
  assert.ok(convert(source, "zenn", (n) => n).body.startsWith("@[card]"));
  assert.equal(unpack(convert(source, "site", (n) => n).source).meta.siteSlug, "original");
});
test("UTC境界をまたぐ集計期間", () =>
  assert.deepEqual(days(2, Date.parse("2026-01-01T00:00:00Z")), ["2025-12-31", "2026-01-01"]));
