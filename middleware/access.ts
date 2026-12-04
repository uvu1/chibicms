import { defineMiddleware } from "void";
import { verifyAccessUser } from "../server/access";

export default defineMiddleware(async (c, next) => {
  const path = c.req.path;
  const method = c.req.method;
  const read = method === "GET" || method === "HEAD";
  if (
    (read &&
      (path === "/api/health" ||
        path === "/__void/ready" ||
        /^\/media\/[^/]+\/[^/]+$/.test(path))) ||
    ((read || method === "POST") && /^\/api\/delivery\/[^/]+$/.test(path))
  )
    return next();

  const url = new URL(c.req.url);
  const development =
    import.meta.env.DEV && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (!development && !(await verifyAccessUser(c.req.header("Cf-Access-Jwt-Assertion"), c.env))) {
    return c.text("Cloudflare Access の認証が必要です", 401, { "Cache-Control": "no-store" });
  }
  if (!read) {
    const origin = c.req.header("origin");
    if (origin && origin !== url.origin) return c.text("異なるオリジンからの変更です", 403);
    if (!c.req.header("content-type")?.startsWith("application/json"))
      return c.text("JSON リクエストが必要です", 415);
  }
  return next();
});
