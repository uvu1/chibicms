import { defineHandler } from "void";
import { db, desc, gte } from "void/db";
import { jobs, attempts, publications, metrics } from "../../db/schema";
import { repository, local } from "../../server/repository";
import { days, unpack } from "../../shared/articles";
import { importExisting } from "../../server/imports";
import { tick } from "../../server/publish";
export const GET = defineHandler(async (c) => {
  const articles = await repository(c.env).all();
  if (!local) await importExisting(c.env, articles);
  if (local) await tick(c.env, new URL(c.req.url).origin);
  const [history, results, pubs, stats] = await Promise.all([
    db
      .select({
        id: jobs.id,
        slug: jobs.slug,
        due: jobs.due,
        targets: jobs.targets,
        revision: jobs.revision,
        state: jobs.state,
      })
      .from(jobs)
      .orderBy(desc(jobs.due)),
    db
      .select({
        id: attempts.id,
        job: attempts.job,
        target: attempts.target,
        status: attempts.status,
        error: attempts.error,
      })
      .from(attempts),
    db.select().from(publications),
    db
      .select()
      .from(metrics)
      .where(gte(metrics.day, days(30)[0])),
  ]);
  c.header("Cache-Control", "no-store");
  return {
    local,
    articles: articles.map((a) => ({
      slug: a.slug,
      revision: a.revision,
      updated: a.updated,
      ...unpack(a.source),
    })),
    jobs: history,
    results,
    publications: pubs,
    metrics: stats,
  };
});
