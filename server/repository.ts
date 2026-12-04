import { db, eq, and, desc } from "void/db";
import { drafts } from "../db/schema";
import { storage } from "void/storage";
import { github, bytes, check, type Bindings } from "./github";
import { pack, unpack, validImage, validSlug } from "../shared/articles";
import { seedLocal } from "./local";
export const local = import.meta.env.DEV;
const decode = (data: Uint8Array) => new TextDecoder().decode(data);
export function repository(env: Bindings) {
  const git = github(env);
  async function all() {
    if (!local) return git.articles();
    await seedLocal();
    return (await db.select().from(drafts).orderBy(desc(drafts.updated))).map((a) => ({
      ...a,
      commit: a.revision,
    }));
  }
  async function read(slug: string) {
    if (local) {
      const a = await db.select().from(drafts).where(eq(drafts.slug, slug)).get();
      return a && { ...a, commit: a.revision };
    }
    const commit = await git.head();
    const f = await git.file("articles/" + slug + ".md", commit);
    return f && { slug, source: decode(f.data), revision: f.sha, commit };
  }
  async function save(input: any) {
    const { slug, title, body, revision = "", topics = [], images = {} } = input;
    check(
      validSlug(slug) && typeof title === "string" && title.trim() && typeof body === "string",
      "タイトルと本文を確認してください",
    );
    check(
      Array.isArray(topics) && topics.length <= 5 && topics.every((t) => typeof t === "string"),
      "タグは5件までです",
    );
    const old = await read(slug);
    check(
      (old?.revision || "") === revision,
      "別の編集が保存されました。再読み込みしてください。",
      409,
    );
    const meta = old
      ? unpack(old.source).meta
      : { date: new Date().toISOString(), emoji: "📝", type: "tech" };
    const source = pack({ ...meta, title: title.trim(), topics }, body);
    for (const [name, data] of Object.entries(images)) {
      check(
        validImage(name) && typeof data === "string" && data.length < 7_000_000,
        "画像の形式またはサイズが不正です",
      );
    }
    if (!local) {
      await git.assertPrivateDraftBranch();
      const commit = await git.save(slug, revision, source, images);
      const saved = await git.file("articles/" + slug + ".md", commit);
      check(saved, "保存した版を読み込めませんでした", 502);
      return { slug, source, revision: saved.sha, commit };
    } else {
      for (const [name, data] of Object.entries(images))
        await storage.put("draft/" + name, bytes(data as string));
      const next = { revision: crypto.randomUUID(), source, updated: new Date().toISOString() };
      if (old) {
        const result = await db
          .update(drafts)
          .set(next)
          .where(and(eq(drafts.slug, slug), eq(drafts.revision, revision)))
          .returning();
        check(result.length, "同時に更新されました", 409);
      } else {
        const result = await db
          .insert(drafts)
          .values({ slug, ...next })
          .onConflictDoNothing()
          .returning();
        check(result.length, "同じ記事が作成済みです", 409);
      }
      return { slug, ...next, commit: next.revision };
    }
  }
  async function image(name: string, ref?: string) {
    check(validImage(name), "画像名が不正です");
    if (local) {
      const obj = await storage.get("draft/" + name);
      return obj && new Uint8Array(await obj.arrayBuffer());
    }
    return (await git.file("images/" + name, ref))?.data;
  }
  return { all, read, save, image, git };
}
