import pages from "pagescms/server-entry";
import { Hono } from "hono";
import { verifyAccessUser } from "../server/access";
import { GET as image } from "../routes/media/[revision]/[name]";
import { GET as delivery, POST as result } from "../routes/api/delivery/[id]";
import { tick } from "../server/publish";
import { collect } from "../server/analytics";
import { businessEnv } from "./plugins/settings";
import { overview, projectLanding } from "./plugins/project";

const external = new Hono()
  .get("/media/:revision/:name", image)
  .get("/api/delivery/:id", delivery)
  .post("/api/delivery/:id", result);

export default {
  async fetch(request: Request, env: Record<string, string>, ctx: ExecutionContext) {
    const url = new URL(request.url);
    const path = url.pathname;
    // Public prefixes terminate at a separate router, never fall through to Pages.
    if (path.startsWith("/media/") || path.startsWith("/api/delivery/"))
      return external.fetch(request, businessEnv(env));
    const webhook = path === "/api/webhook/github" && request.method === "POST";
    const local = import.meta.env.DEV && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (
      !webhook &&
      !local &&
      !(await verifyAccessUser(request.headers.get("Cf-Access-Jwt-Assertion") ?? undefined, env))
    )
      return new Response("Cloudflare Access の認証が必要です", {
        status: 401,
        headers: { "Cache-Control": "no-store" },
      });
    if (request.method === "GET" && projectLanding(path)) {
      url.pathname = overview;
      return Response.redirect(url.href, 302);
    }
    const response = await pages.fetch(request, (promise) => ctx.waitUntil(promise));
    if (request.method === "POST" && path === "/api/auth/sign-out" && response.ok) {
      const result = new Response(response.body, response);
      result.headers.append(
        "Set-Cookie",
        "__Host-chibi-signed-out=1; Path=/; Secure; HttpOnly; SameSite=Lax",
      );
      return result;
    }
    return response;
  },
  async scheduled(event: ScheduledController, env: Record<string, string>) {
    if (env.CHIBI_LIVE !== "true" || !env.CMS_ORIGIN || import.meta.env.DEV) return;
    const settings = businessEnv(env);
    if (event.cron === "5 0 * * *") await collect(settings, event.scheduledTime);
    else await tick(settings, env.CMS_ORIGIN, event.scheduledTime);
  },
};
