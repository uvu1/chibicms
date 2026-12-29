import test from "node:test";
import assert from "node:assert/strict";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
const local = (options) => new Miniflare(convertV4MiniflareOptions({ cf: false, ...options }));
import { build } from "esbuild";
import { resolve } from "node:path";
import { readFileSync, readdirSync } from "node:fs";
import { exportJWK, generateKeyPair, SignJWT, exportPKCS8, decodeJwt } from "jose";

const runtime = {
  compatibilityDate: "2026-08-20",
  compatibilityFlags: ["nodejs_compat"],
  d1Databases: ["DATABASE", "DB"],
  r2Buckets: ["STORAGE"],
};
test("本番ビルド: Access → Pages セッション、例外経路、構造化更新のセッション必須", async (t) => {
  const { publicKey, privateKey } = await generateKeyPair("RS256");
  const jwk = await exportJWK(publicKey);
  const issuer = "https://cms-test.cloudflareaccess.com";
  const jwt = await new SignJWT({ email: "owner@example.com" })
    .setProtectedHeader({ alg: "RS256", kid: "local" })
    .setIssuer(issuer)
    .setAudience("test")
    .setSubject("test")
    .setExpirationTime("5m")
    .sign(privateKey);
  const mf = local({
    ...runtime,
    modulesRoot: resolve("dist/worker"),
    modules: [
      "index.js",
      ...readdirSync("dist/worker/assets")
        .filter((f) => f.endsWith(".js"))
        .map((f) => "assets/" + f),
    ].map((path) => ({ type: "ESModule", path: resolve("dist/worker", path) })),
    bindings: {
      ACCESS_TEAM_DOMAIN: issuer,
      ACCESS_AUD: "test",
      ACCESS_OWNER_EMAIL: "owner@example.com",
      BETTER_AUTH_SECRET: crypto.randomUUID(),
      BETTER_AUTH_URL: "https://cms.test",
    },
    outboundService: async (req) => {
      assert.equal(req.url, issuer + "/cdn-cgi/access/certs");
      return Response.json({ keys: [{ ...jwk, kid: "local" }] });
    },
  });
  t.after(() => mf.dispose());
  const headers = { "Cf-Access-Jwt-Assertion": jwt };
  const status = async (path, init) =>
    (await mf.dispatchFetch("https://cms.test" + path, init)).status;
  assert.equal(await status("/"), 401);
  assert.equal(await status("/api/plugins/chibi/calendar"), 401);
  assert.equal(await status("/api/plugins/chibi/calendar", { headers }), 401);
  assert.equal(
    await status("/api/entries/structured", {
      headers: { ...headers, Origin: "https://cms.test", "Content-Type": "application/json" },
      method: "PATCH",
      body: "{}",
    }),
    401,
  );
  assert.equal(await status("/api/delivery/test"), 401);
  assert.equal(await status("/media/abc/file.png"), 404);
  const landing = await mf.dispatchFetch("https://cms.test/github/uvu1/articles/main", {
    headers,
    redirect: "manual",
  });
  assert.equal(landing.headers.get("location"), "https://cms.test/github/uvu1/articles/drafts");
  const db = await mf.getD1Database("DATABASE");
  for (const folder of ["node_modules/pagescms/drizzle", "plugins/migrations"]) {
    for (const file of readdirSync(folder)
      .filter((f) => f.endsWith(".sql"))
      .sort()) {
      for (const sql of readFileSync(folder + "/" + file, "utf8").split("--> statement-breakpoint"))
        if (sql.trim()) await db.prepare(sql).run();
    }
  }
  const pocket = (action, extra = {}) =>
    mf.dispatchFetch("https://cms.test/api/auth/chibi/pocket", {
      method: "POST",
      headers: {
        ...headers,
        Origin: "https://cms.test",
        "Content-Type": "application/json",
        "X-Chibi-Pocket": action,
        ...extra,
      },
      body: "{}",
    });
  assert.equal((await pocket("link")).status, 401);
  assert.equal((await pocket("auto", { Origin: "https://other.test" })).status, 403);
  assert.deepEqual(await (await pocket("auto")).json(), { authenticated: false });
  await db
    .prepare(
      `INSERT INTO user(id,name,email,email_verified,onboarding_completed_at,created_at,updated_at) VALUES('owner','Owner','test@example.com',1,1,1,1)`,
    )
    .run();
  await db
    .prepare(
      `INSERT INTO account(id,user_id,provider_id,account_id,created_at,updated_at) VALUES('one','owner','github','53385458',1,1)`,
    )
    .run();
  const { createHash } = await import("node:crypto");
  const hash = createHash("sha256")
    .update(JSON.stringify({ issuer, audience: "test", subject: "test" }))
    .digest("hex");
  await db.prepare(`INSERT INTO chibi_pocket_link VALUES(1,?,'owner','one')`).bind(hash).run();
  const login = await pocket("auto");
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { authenticated: true });
  const Cookie = login.headers
    .getSetCookie()
    .map((line) => line.split(";")[0])
    .join("; ");
  const owner = { Cookie, "x-pagescms-account": "owner" };
  assert.equal((await pocket("unlink", { Cookie })).status, 401);
  assert.equal((await (await pocket("unlink", owner)).json()).linked, false);
  assert.equal((await (await pocket("auto")).json()).authenticated, false);
  assert.equal((await (await pocket("link", owner)).json()).matches, true);
  const other = await new SignJWT({ email: "owner@example.com" })
    .setProtectedHeader({ alg: "RS256", kid: "local" })
    .setIssuer(issuer)
    .setAudience("test")
    .setSubject("other")
    .setExpirationTime("5m")
    .sign(privateKey);
  assert.equal(
    (await (await pocket("auto", { "Cf-Access-Jwt-Assertion": other })).json()).authenticated,
    false,
  );
  assert.equal((await pocket("link", { ...owner, "Cf-Access-Jwt-Assertion": other })).status, 403);
  assert.equal(
    (await (await pocket("auto", { Cookie: "__Host-chibi-signed-out=1" })).json()).authenticated,
    false,
  );
  await db.prepare(`DELETE FROM account WHERE id='one'`).run();
  assert.equal((await (await pocket("login")).json()).authenticated, false);
});

test("プラグインの実ハンドラ + ローカルD1/R2: 重複・全7組・失敗版固定", async (t) => {
  // Test-only entry point after Pages admission. Never included in the Worker build.
  const { outputFiles } = await build({
    stdin: {
      resolveDir: process.cwd(),
      contents: `
    import plugin from './plugins/server.ts'
    import {fieldValidationIssues} from './node_modules/pagescms/src/shared/field-validation-error.ts'
    export default { async fetch(request,env){
      const services=plugin({},{}).create(env)
      const path=new URL(request.url).pathname.split('/').pop()
      if(path==='policy') {
        try {return Response.json(await services.policies[0].authorize(await request.json()))}
        catch(e){return Response.json({issues:fieldValidationIssues(e)},{status:400})}
      }
      const route=services.routes.find(r=>r.path===path)
      if(route.access!=='manager')throw Error('unexpected admission')
      return route.handle(request,{repository:{owner:'uvu1',repo:'articles',branch:request.headers.get('branch')||'drafts'}})
    } }`,
    },
    bundle: true,
    write: false,
    format: "esm",
    external: ["cloudflare:workers"],
    define: { "import.meta.env.DEV": "true" },
    alias: {
      "void/schema-d1": "drizzle-orm/sqlite-core",
      "void/db": resolve("runtime.server.ts"),
      "void/storage": resolve("runtime.server.ts"),
      void: resolve("runtime.server.ts"),
    },
  });
  const { privateKey } = await generateKeyPair("RS256", { extractable: true });
  const mf = local({
    ...runtime,
    modules: true,
    script: outputFiles[0].text,
    bindings: {
      CHIBI_LIVE: "true",
      CHIBI_APP_ID: "1",
      CHIBI_INSTALLATION_ID: "2",
      CHIBI_APP_PKCS8: await exportPKCS8(privateKey),
      GOOGLE_CALENDAR_ID: "calendar",
      GOOGLE_CALENDAR_SERVICE_EMAIL: "test@example.com",
      GOOGLE_CALENDAR_PRIVATE_KEY: await exportPKCS8(privateKey),
    },
    outboundService: async (req) => {
      if (req.url === "https://api.github.com/app/installations/2/access_tokens")
        return Response.json({ token: "mock" });
      if (req.url === "https://api.github.com/repos/uvu1/articles")
        return Response.json({ private: true });
      if (req.url === "https://oauth2.googleapis.com/token") {
        const token = new URLSearchParams(await req.text()).get("assertion");
        assert.equal(
          decodeJwt(token).scope,
          "https://www.googleapis.com/auth/calendar.events.readonly",
        );
        return Response.json({ access_token: "mock" });
      }
      const url = new URL(req.url);
      assert.equal(
        url.origin + url.pathname,
        "https://www.googleapis.com/calendar/v3/calendars/calendar/events",
      );
      assert.equal(url.searchParams.get("singleEvents"), "true");
      assert.equal(url.searchParams.get("fields"), "nextPageToken,items(id,summary,start,end)");
      const next = url.searchParams.has("pageToken");
      return Response.json({
        nextPageToken: next ? undefined : "two",
        items: [
          {
            id: "repeat_" + Number(next),
            summary: "参加記",
            attendees: ["private"],
            hangoutLink: "private",
            start: { date: "2027-01-01" },
            end: { date: "2027-01-03" },
          },
        ],
      });
    },
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  for (const file of readdirSync("../db/migrations")
    .filter((f) => f.endsWith(".sql"))
    .sort()) {
    for (const sql of readFileSync("../db/migrations/" + file, "utf8").split(
      "--> statement-breakpoint",
    ))
      if (sql.trim()) await db.prepare(sql).run();
  }
  const call = (route, body, branch = "drafts") =>
    mf.dispatchFetch("https://cms.test/api/plugins/chibi/" + route, {
      method: body ? "POST" : "GET",
      headers: { branch, "Content-Type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal((await call("state", null, "main")).status, 403);
  const authorize = async (operation, branch, collection, path) =>
    (
      await (
        await call("policy", {
          operation,
          target: { repository: { owner: "uvu1", repo: "articles" }, branch, collection, path },
        })
      ).json()
    ).allowed;
  const file = "articles/article-12345.md";
  assert.equal(await authorize("entry.update", "drafts", "articles", file), true);
  assert.equal(await authorize("entry.create", "drafts", "articles", file), true);
  assert.equal(await authorize("entry.update", "drafts", "compose", file), false);
  for (const op of ["entry.create", "entry.update"]) {
    assert.equal(await authorize(op, "drafts", "articles", "articles/sample-2026.md"), true);
    assert.equal(await authorize(op, "drafts", "articles", "articles/../secret.md"), false);
    assert.equal(await authorize(op, "main", "articles", "articles/sample-2026.md"), false);
  }
  for (const name of ["bad name.md", "abc", "日本語.md", "x".repeat(51) + ".md"]) {
    const response = await call("policy", {
      operation: "entry.create",
      target: {
        repository: { owner: "uvu1", repo: "articles" },
        branch: "drafts",
        collection: "articles",
        path: "articles/" + name,
      },
    });
    assert.equal(response.status, 400);
    const [issue] = (await response.json()).issues;
    assert.equal(issue.path, "filename");
    assert.match(issue.message, /1〜50/);
  }
  for (const branch of ["main", "zenn-published"]) {
    assert.equal(await authorize("entry.update", branch, "articles", file), false);
    assert.equal(await authorize("media.write", branch, "images", "images/file.png"), false);
  }
  const change = async (body) => {
    const r = await call("change", body);
    assert.equal(r.status, 200);
    return r.json();
  };
  // Non-calendar entries are saved by Pages, not by the calendar-only change endpoint.
  const release = { op: "release", slug: "sample-2026", revision: "short" };
  await db
    .prepare("INSERT INTO dev_drafts (slug,revision,source,updated) VALUES(?,?,?,?)")
    .bind(release.slug, release.revision, "---\ntitle: test\n---\ntest", new Date().toISOString())
    .run();
  const denied = await call("change", { ...release, targets: ["site", "zenn"] });
  assert.equal(denied.status, 400);
  assert.match((await denied.json()).error, /Zenn/);
  assert.ok((await change({ ...release, targets: ["site", "qiita"] })).id);
  const calendar = await call("calendar?start=2027-01-01&end=2027-02-01");
  const { events } = await calendar.json();
  assert.equal(events.length, 2);
  assert.notEqual(events[0].slug, events[1].slug);
  assert.ok(!JSON.stringify(events).includes("private"));
  const { participantDraft } = await import("../plugins/tokyo.ts");
  const draft = {
    ...participantDraft(events[0]),
    body: "![](/images/check.png)",
    images: { "check.png": "YWJj" },
  };
  const saved = await change(draft);
  assert.equal((await call("change", draft)).status, 409);
  const bucket = await mf.getR2Bucket("STORAGE");
  const image = `public/${saved.revision}/check.png`;
  assert.equal(await bucket.get(image), null);
  const failed = await change({
    op: "release",
    slug: draft.slug,
    revision: saved.revision,
    targets: ["site"],
    fail: "site",
  });
  assert.ok(failed.id);
  assert.equal(await bucket.get(image), null);
  for (let mask = 1; mask <= 7; mask++) {
    const targets = ["site", "zenn", "qiita"].filter((_, i) => mask & (1 << i));
    const { id } = await change({
      op: "release",
      slug: draft.slug,
      revision: saved.revision,
      targets,
      fail: mask === 7 ? "qiita" : undefined,
    });
    assert.equal(await (await bucket.get(image)).text(), "abc");
    const rows = (
      await db
        .prepare("select id, target, status from attempts where job=? order by target")
        .bind(id)
        .all()
    ).results;
    assert.deepEqual(
      rows.map((r) => r.target),
      targets.sort(),
    );
    assert.deepEqual(
      rows.filter((r) => r.status === "failed").map((r) => r.target),
      mask === 7 ? ["qiita"] : [],
    );
    if (mask === 7) {
      await db.prepare("update dev_drafts set revision='next' where slug=?").bind(draft.slug).run();
      await change({ op: "retry", id: id + "-qiita" });
      assert.equal(
        await db
          .prepare("select revision from publications where target='qiita' and slug=?")
          .bind(draft.slug)
          .first("revision"),
        saved.revision,
      );
      assert.equal((await call("change", { op: "retry", id: id + "-site" })).status, 409);
    }
  }
});
