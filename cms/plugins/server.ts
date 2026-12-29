import type { ServerPluginModule } from "pagescms";
import { Hono } from "hono";
import { GET as calendar } from "../../routes/api/calendar";
import { GET as state } from "../../routes/api/state";
import { POST as change } from "../../routes/api/change";
import { businessEnv } from "./settings";
import { pocketAuth } from "./pocket.server";
import { repository as drafts } from "../../server/repository";
import { github } from "../../server/github";
import { validSlug } from "../../delivery/publisher";

const api = new Hono()
  .get("/api/plugins/chibi/calendar", calendar)
  .get("/api/plugins/chibi/state", state)
  .post("/api/plugins/chibi/change", change);

function project(repository?: { owner: string; repo: string }, branch?: string) {
  return repository?.owner === "uvu1" && repository.repo === "articles" && branch === "drafts";
}

export default (() => ({
  id: "chibi",
  create(environment) {
    const env = businessEnv(environment as Record<string, string>);
    return {
      auth: { plugins: [pocketAuth(env, (environment as { DATABASE: D1Database }).DATABASE)] },
      policies: [
        {
          async discover({ resources }) {
            return {
              visibility: "filtered",
              resources: resources.filter(
                (resource) => resource.type !== "branch" || resource.name === "drafts",
              ),
            };
          },
          async authorize({ operation, target }) {
            const deny = { allowed: false, reason: "permission_denied" } as const;
            if (
              [
                "entry.rename",
                "entry.delete",
                "media.delete",
                "media.rename",
                "media.replace",
                "configuration.update",
                "branch.create",
                "action.run",
                "action.rerun",
              ].includes(operation)
            )
              return deny;
            if (["entry.update", "entry.create", "media.write"].includes(operation)) {
              if (
                !project(target?.repository, target?.branch) ||
                target?.visibility === "public" ||
                env.CHIBI_LIVE !== "true"
              )
                return deny;
              // 3.11 checks the parent first, then the actual generated filename.
              const path = target?.path ?? "";
              const file =
                path.startsWith("articles/") &&
                path.endsWith(".md") &&
                validSlug(path.slice(9, -3));
              if (operation === "entry.update" && (target?.collection !== "articles" || !file))
                return deny;
              if (operation === "entry.create") {
                if (target?.collection !== "articles") return deny;
                if (!file && path !== "" && path !== "articles") {
                  if (!/^articles\/[^/]+$/.test(path)) return deny;
                  // Pages 3.11 fieldValidationIssues: surface the error in the creation form.
                  const message =
                    "ファイル名は半角英小文字・数字・ハイフン・アンダースコアの1〜50文字に .md を付けてください（例: sample-2026.md）。";
                  throw new Error(
                    "Content validation failed: " + JSON.stringify([{ path: "filename", message }]),
                  );
                }
              }
              await github(env).assertPrivateDraftBranch();
            }
            return { allowed: true };
          },
        },
      ],
      routes: (["calendar", "state", "image", "change"] as const).map((path) => ({
        path,
        access: "manager" as const,
        method: path === "change" ? ("POST" as const) : ("GET" as const),
        async handle(request, { repository, user }) {
          if (!project(repository ?? undefined, repository?.branch))
            return new Response(null, { status: 403 });
          if (path === "image") {
            const query = new URL(request.url).searchParams;
            if (query.get("account") !== user?.id) return new Response(null, { status: 403 });
            const name = query.get("name") ?? "";
            const bytes = await drafts(env).image(name);
            return bytes
              ? new Response(new Uint8Array(bytes), {
                  headers: {
                    "Cache-Control": "private, no-store",
                    "X-Content-Type-Options": "nosniff",
                    "Content-Type": "image/" + name.split(".").pop()!.replace("jpg", "jpeg"),
                  },
                })
              : new Response(null, { status: 404 });
          }
          if (
            path === "change" &&
            !import.meta.env.DEV &&
            (env.CHIBI_LIVE !== "true" || !env.CMS_ORIGIN)
          )
            return Response.json({ error: "ステージングでは変更できません" }, { status: 403 });
          if (path === "change") {
            const input = (await request.clone().json()) as {
              op?: string;
              revision?: string;
              slug?: string;
            };
            // This endpoint can initialize a calendar draft, never reserialize existing Markdown.
            if (
              input.op === "save" &&
              (input.revision !== "" || !/^event-[a-f0-9]{32}$/.test(input.slug ?? ""))
            )
              return Response.json(
                { error: "既存記事は下書き一覧から編集してください" },
                { status: 403 },
              );
          }
          return api.fetch(request, env);
        },
      })),
    };
  },
})) satisfies ServerPluginModule;
