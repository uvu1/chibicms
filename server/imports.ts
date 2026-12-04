import { db } from "void/db";
import { imports, publications } from "../db/schema";
import { github, type Bindings } from "./github";
import { unpack } from "../shared/articles";

export async function importExisting(
  env: Bindings,
  articles: { slug: string; source: string; revision: string }[],
) {
  const known = new Set((await db.select().from(imports)).map((i) => i.slug));
  const fresh = articles.filter((a) => !known.has(a.slug));
  if (!fresh.length) return;
  const repo = github(env);
  const [site, zenn, qiita] = await Promise.all([
    repo.directory("main", "articles"),
    repo.directory("zenn-published", "articles"),
    repo.directory(env.DRAFT_BRANCH || "drafts", "qiita-meta"),
  ]);
  for (const a of fresh) {
    const path = a.slug + ".md",
      rows = [];
    for (const [target, entries] of [
      ["site", site],
      ["zenn", zenn],
    ] as const) {
      const existing = entries.get(path);
      if (!existing) continue;
      const { meta } = unpack(existing.source);
      if (target === "site" ? meta.draft === true : meta.published !== true) continue;
      rows.push({
        slug: a.slug,
        target,
        external: target === "site" ? meta.siteSlug || a.slug : a.slug,
        revision: existing.revision,
        meta: "{}",
        time: 0,
      });
    }
    const record = qiita.get(a.slug + ".json");
    if (record) {
      const meta = JSON.parse(record.source);
      if (meta.id)
        rows.push({
          slug: a.slug,
          target: "qiita",
          external: meta.id,
          revision: "imported",
          meta: JSON.stringify(meta),
          time: 0,
        });
    }
    const mark = db.insert(imports).values({ slug: a.slug }).onConflictDoNothing();
    if (rows.length)
      await db.batch([db.insert(publications).values(rows).onConflictDoNothing(), mark]);
    else await mark;
  }
}
