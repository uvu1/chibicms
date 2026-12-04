import { db } from "void/db";
import { drafts, publications, metrics } from "../db/schema";
import { days, pack } from "../shared/articles";
const seed = [
  [
    "building-chibi-cms",
    "小さな CMS をつくる",
    "Vue",
    "執筆環境を自分の手で育てる。管理画面から各媒体に届ける流れを整理しました。",
  ],
  [
    "cloudflare-notes",
    "Cloudflare Workers で始める個人開発",
    "Cloudflare",
    "小さなアプリを Workers に載せるまでの手順をまとめます。",
  ],
  [
    "markdown-workflow",
    "Markdown と暮らすための小さな工夫",
    "Markdown",
    "普段のエディタとブラウザを行き来できる執筆環境を作ります。",
  ],
];
export async function seedLocal() {
  if ((await db.select({ id: drafts.slug }).from(drafts).limit(1)).length) return;
  const dates = days(30);
  const statements: any[] = [];
  for (const [i, [slug, title, tag, body]] of seed.entries()) {
    const revision = "demo-" + i;
    const source = pack(
      { title, topics: [tag], date: dates[0], emoji: "🌱", type: "tech" },
      "## はじめに\n\n" + body + "\n\n## 作業メモ\n\n- 原稿を書く\n- プレビューを確認する",
    );
    statements.push(
      db
        .insert(drafts)
        .values({
          slug,
          revision,
          source,
          updated: new Date(Date.now() - i * 86400000).toISOString(),
        })
        .onConflictDoNothing(),
    );
    if (i === 2) continue;
    for (const target of ["site", "zenn", "qiita"].slice(0, 3 - i)) {
      statements.push(
        db
          .insert(publications)
          .values({ slug, target, revision, external: slug, meta: "{}", time: Date.now() })
          .onConflictDoNothing(),
      );
      for (const [j, day] of dates.entries()) {
        statements.push(
          db
            .insert(metrics)
            .values({ slug, target, day, views: (j * 17 + i * 13 + target.length) % 43 })
            .onConflictDoNothing(),
        );
      }
    }
  }
  // D1 limits statements per request. Seeding is idempotent.
  for (let i = 0; i < statements.length; i += 25)
    await db.batch(statements.slice(i, i + 25) as any);
}
