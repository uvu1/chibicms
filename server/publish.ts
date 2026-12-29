import { db, eq, and, lte, sql } from "void/db";
import { storage } from "void/storage";
import { jobs, attempts, publications } from "../db/schema";
import {
  targets,
  convert,
  unpack,
  validZennSlug,
  zennSlugMessage,
  type Target,
} from "../shared/articles";
import { check, type Bindings } from "./github";
import { repository, local } from "./repository";
import { publicationPlan } from "../delivery/publisher";

export async function finish(
  id: string,
  ok: boolean,
  external = "",
  meta: Record<string, unknown> = {},
  error = "公開処理が失敗しました",
) {
  const a = await db.select().from(attempts).where(eq(attempts.id, id)).get();
  check(a, "公開処理が見つかりません", 404);
  if (a.status !== "running") return;
  const j = await db.select().from(jobs).where(eq(jobs.id, a.job)).get();
  check(j?.revision, "公開版が未確定です", 409);
  const update = db
    .update(attempts)
    .set({ status: ok ? "success" : "failed", error: ok ? null : error })
    .where(eq(attempts.id, id));
  if (ok) {
    // Keep failed attempts private. Older, already-running jobs used public/ directly.
    const snapshot = JSON.parse(a.artifact);
    const manifest = await storage.get("work/" + id + "/images");
    if (manifest) {
      const names = JSON.parse(await manifest.text()) as string[];
      for (const name of names) {
        const staged = await storage.get("work/" + id + "/" + name);
        check(staged, "配信画像が見つかりません", 502);
        await storage.put("public/" + snapshot.commit + "/" + name, staged.body);
      }
    }
    const values = {
      slug: j.slug,
      target: a.target,
      revision: j.revision,
      commit: snapshot.commit,
      external,
      meta: JSON.stringify(meta),
      time: Date.now(),
    };
    await db.batch([
      db
        .insert(publications)
        .values(values)
        .onConflictDoUpdate({ target: [publications.slug, publications.target], set: values }),
      update,
    ]);
  } else await update;
}
async function deliver(env: Bindings, id: string, fail = false) {
  const a = await db.select().from(attempts).where(eq(attempts.id, id)).get();
  check(a, "公開処理がありません", 404);
  const snapshot = JSON.parse(a.artifact);
  const claimed = await db
    .update(attempts)
    .set({ status: "running", error: null })
    .where(
      and(
        eq(attempts.id, id),
        eq(attempts.status, "ready"),
        sql`NOT EXISTS (SELECT 1 FROM attempts AS active JOIN jobs AS parent ON parent.id = active.job WHERE active.status = 'running' AND active.target = ${a.target} AND parent.slug = ${snapshot.slug})`,
      ),
    )
    .returning();
  if (!claimed.length) return;
  try {
    const item = snapshot,
      repo = repository(env);
    const previous = await db
      .select()
      .from(publications)
      .where(and(eq(publications.slug, item.slug), eq(publications.target, a.target)))
      .get();
    const meta = previous ? JSON.parse(previous.meta) : {};
    const md = unpack(item.source);
    const qiitaMeta = { private: item.visibility === "limited", ...meta };
    const content = convert(
      item.source,
      a.target as Target,
      (name) => item.origin + "/media/" + item.commit + "/" + name,
      qiitaMeta,
    );
    for (const name of content.images) {
      const data = await repo.image(name, item.commit);
      check(data, "画像が見つかりません: " + name);
      await storage.put("work/" + id + "/" + name, data);
    }
    const external =
      previous?.external || (a.target === "site" ? md.meta.siteSlug : meta.id) || item.slug;
    const output = {
      slug: item.slug,
      target: a.target as Target,
      external,
      source: content.source,
    };
    publicationPlan(output);
    if (content.images.length)
      await storage.put("work/" + id + "/images", JSON.stringify(content.images));
    await storage.put("work/" + id, JSON.stringify(output));
    if (local) {
      if (fail) throw new Error("開発用の失敗を再現しました");
      await finish(id, true, external, a.target === "qiita" ? { ...qiitaMeta, id: external } : {});
    } else await repo.git.dispatch(id);
  } catch (e) {
    await finish(id, false, "", {}, e instanceof Error ? e.message : "公開に失敗しました");
  }
}
export async function runJob(env: Bindings, id: string, origin: string, instant?: any) {
  const job = await db.select().from(jobs).where(eq(jobs.id, id)).get();
  if (!job || !["scheduled", "preparing"].includes(job.state)) return;
  let artifact = job.snapshot;
  if (job.state === "scheduled") {
    const article =
      instant || (artifact ? JSON.parse(artifact) : await repository(env).read(job.slug));
    if (!article) {
      await db
        .update(jobs)
        .set({ state: "missing" })
        .where(and(eq(jobs.id, id), eq(jobs.state, "scheduled")));
      return;
    }
    artifact = JSON.stringify({
      slug: job.slug,
      source: article.source,
      revision: article.revision,
      commit: article.commit,
      origin,
      visibility: job.visibility,
    });
    const claimed = await db
      .update(jobs)
      .set({ state: "preparing", snapshot: artifact, revision: article.revision })
      .where(and(eq(jobs.id, id), eq(jobs.state, "scheduled")))
      .returning();
    if (!claimed.length) return;
  }
  check(artifact, "公開する原稿の版がありません", 409);
  const list = JSON.parse(job.targets) as Target[];
  const work = list.map((target) => ({
    id: id + "-" + target,
    job: id,
    target,
    status: "ready",
    artifact,
  }));
  await db.batch([
    db.insert(attempts).values(work).onConflictDoNothing(),
    db
      .update(jobs)
      .set({ state: "started" })
      .where(and(eq(jobs.id, id), eq(jobs.state, "preparing"))),
  ]);
  for (const a of work) await deliver(env, a.id, local && job.fail === a.target);
}
export async function release(env: Bindings, input: any, origin: string) {
  const list = input.targets;
  check(
    Array.isArray(list) &&
      list.length &&
      new Set(list).size === list.length &&
      list.every((t) => targets.includes(t)),
    "投稿先を選んでください",
  );
  check(!list.includes("zenn") || validZennSlug(input.slug), zennSlugMessage);
  const article = await repository(env).read(input.slug);
  check(
    article && article.revision === input.revision,
    "公開前に保存済みの版を確認してください",
    409,
  );
  const now = Date.now(),
    due = input.due ? Date.parse(input.due) : now;
  check(Number.isFinite(due) && (!input.due || due > now), "未来の公開日時を指定してください");
  const id = crypto.randomUUID();
  await db.insert(jobs).values({
    id,
    slug: input.slug,
    due,
    targets: JSON.stringify(list),
    visibility: input.visibility === "limited" ? "limited" : "public",
    state: "scheduled",
    snapshot: input.due ? null : JSON.stringify(article),
    fail: local ? input.fail : null,
  });
  if (!input.due) await runJob(env, id, origin, article);
  return { id };
}
export async function tick(env: Bindings, origin: string, now = Date.now()) {
  const due = await db
    .select()
    .from(jobs)
    .where(and(eq(jobs.state, "scheduled"), lte(jobs.due, now)));
  for (const j of due) await runJob(env, j.id, origin);
  const preparing = await db.select().from(jobs).where(eq(jobs.state, "preparing"));
  for (const j of preparing) await runJob(env, j.id, origin);
  const pending = await db.select().from(attempts).where(eq(attempts.status, "ready"));
  for (const a of pending) await deliver(env, a.id);
}
export async function retry(env: Bindings, id: string) {
  const result = await db
    .update(attempts)
    .set({ status: "ready" })
    .where(and(eq(attempts.id, id), eq(attempts.status, "failed")))
    .returning();
  check(result.length, "失敗した公開だけを再試行できます", 409);
  await deliver(env, id);
}
