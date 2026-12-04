import { defineHandler } from "void";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { storage } from "void/storage";
import { db, eq } from "void/db";
import { attempts } from "../../../db/schema";
import { finish } from "../../../server/publish";
const issuer = "https://token.actions.githubusercontent.com";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks"));
const handler = defineHandler(async (c) => {
  const token = c.req.header("Authorization")?.match(/^Bearer (.+)$/)?.[1];
  if (!token || !c.env.CMS_ORIGIN) return c.text("Unauthorized", 401);
  try {
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: c.env.CMS_ORIGIN,
      algorithms: ["RS256"],
    });
    const repo = c.env.ARTICLES_REPO || "uvu1/articles",
      ref = "refs/heads/" + (c.env.WORKFLOW_REF || "main");
    if (
      payload.repository !== repo ||
      payload.workflow_ref !== repo + "/.github/workflows/chibicms.yml@" + ref ||
      payload.ref !== ref ||
      payload.event_name !== "workflow_dispatch"
    )
      return c.text("Forbidden", 403);
  } catch {
    return c.text("Unauthorized", 401);
  }
  const id = c.req.param("id")!,
    a = await db.select().from(attempts).where(eq(attempts.id, id)).get();
  if (!a) return c.notFound();
  if (c.req.method === "POST") {
    const result = await c.req.json();
    await finish(id, result.ok === true, result.external, result.meta, result.error);
    return { ok: true };
  }
  if (a.status !== "running") return c.text("処理済みです", 409);
  const obj = await storage.get("work/" + id);
  return obj
    ? new Response(obj.body, {
        headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
      })
    : c.notFound();
});
export const GET = handler,
  POST = handler;
