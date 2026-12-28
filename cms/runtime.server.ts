import { env } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/d1";
import type { Context } from "hono";
export { and, desc, eq, gte, lte, sql } from "drizzle-orm";

const bindings = env as unknown as { DB: D1Database; STORAGE: R2Bucket };
export const db = drizzle(bindings.DB);
export const storage = bindings.STORAGE;
export function defineHandler(handler: (c: Context) => Promise<unknown>) {
  return async (c: Context) => {
    const result = await handler(c);
    return result instanceof Response ? result : c.json(result as object);
  };
}
