import { defineHandler } from "void";
import { db, and, eq } from "void/db";
import { publications, jobs } from "../../db/schema";
import { repository, local } from "../../server/repository";
import { release, retry } from "../../server/publish";
import { check, Problem } from "../../server/github";
import { validSlug, targets } from "../../shared/articles";
export const POST = defineHandler(async (c) => {
  try {
    const body = await c.req.json();
    if (body.op === "retry") {
      await retry(c.env, body.id);
      return { ok: true };
    }
    if (body.op === "cancel") {
      const result = await db
        .update(jobs)
        .set({ state: "cancelled" })
        .where(and(eq(jobs.id, body.id), eq(jobs.state, "scheduled")))
        .returning();
      check(result.length, "実行済みの予約は解除できません", 409);
      return { ok: true };
    }
    check(
      typeof body.slug === "string" && validSlug(body.slug),
      "slug は英小文字・数字・ハイフン・下線の12〜50文字です",
    );
    if (body.op === "save") return await repository(c.env).save(body);
    if (body.op === "release")
      return await release(c.env, body, c.env.CMS_ORIGIN || new URL(c.req.url).origin);
    if (body.op === "withdraw") {
      check(targets.includes(body.target), "投稿先が不正です");
      if (!local && body.target === "site") {
        const repo = repository(c.env).git;
        const original = await repo.file("articles/" + body.slug + ".md", "main");
        check(original, "記事が見つかりません", 404);
        const { pack, unpack } = await import("../../shared/articles");
        const doc = unpack(new TextDecoder().decode(original.data));
        const { github } = await import("../../server/github");
        await github({ ...c.env, DRAFT_BRANCH: "main" }).save(
          body.slug,
          original.sha,
          pack({ ...doc.meta, draft: true }, doc.body),
          {},
        );
      }
      await db
        .delete(publications)
        .where(and(eq(publications.slug, body.slug), eq(publications.target, body.target)));
      return { ok: true };
    }
    throw new Problem(400, "不明な操作です");
  } catch (e) {
    return Response.json(
      { error: e instanceof Error ? e.message : "処理に失敗しました" },
      { status: e instanceof Problem ? e.status : 500 },
    );
  }
});
