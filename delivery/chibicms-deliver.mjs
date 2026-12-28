// Install in the articles repository beside its pinned Qiita CLI.
import { execFileSync } from "node:child_process";
import { mkdir, writeFile, readFile, mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { publicationPlan } from "./publisher.ts";
const env = process.env;
if (!/^[a-z0-9-]+$/.test(env.ATTEMPT)) throw Error("Invalid attempt");
const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const endpoint = env.CMS_ORIGIN + "/api/delivery/" + env.ATTEMPT;
async function call(options = {}) {
  const issuer = new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  issuer.searchParams.set("audience", env.CMS_ORIGIN);
  const jwt = await fetch(issuer, {
    headers: { Authorization: "Bearer " + env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
  });
  if (!jwt.ok) throw Error("OIDC token request failed");
  const { value } = await jwt.json();
  return fetch(endpoint, {
    ...options,
    headers: { Authorization: "Bearer " + value, "Content-Type": "application/json" },
  });
}
const payload = await call();
if (payload.status === 409) process.exit(0);
if (!payload.ok) throw Error("Cannot load publication");
const publication = await payload.json();
let result;
try {
  const plan = publicationPlan(publication);
  const { slug, source, external } = publication;
  if (plan.kind === "qiita") {
    const root = await mkdtemp(join(tmpdir(), "chibi-qiita-"));
    await mkdir(join(root, "public"));
    const path = join(root, plan.file);
    await writeFile(path, source);
    execFileSync("qiita", ["publish", slug, "--root", root], { env, stdio: "inherit" });
    const published = await readFile(path, "utf8");
    const meta = Bun.YAML.parse(/^---\r?\n([\s\S]*?)\r?\n---/.exec(published)[1]);
    if (!meta.id) throw Error("Qiita article ID missing");
    result = {
      ok: true,
      external: meta.id,
      meta: { id: meta.id, updated_at: meta.updated_at, private: meta.private },
    };
  } else {
    const { branch, file: path } = plan;
    git("fetch", "origin", branch);
    git("checkout", "--detach", "FETCH_HEAD");
    await mkdir("articles", { recursive: true });
    await writeFile(path, source);
    git("add", "--", path);
    if (git("diff", "--cached", "--name-only").trim()) {
      git(
        "-c",
        "user.name=chibicms",
        "-c",
        "user.email=chibicms@users.noreply.github.com",
        "commit",
        "-m",
        "記事を公開",
      );
      git("push", "origin", "HEAD:refs/heads/" + branch);
    }
    result = { ok: true, external };
  }
} catch {
  result = { ok: false, error: "GitHub Actions の公開ステップを確認してください" };
}
let reported = false;
for (let i = 0; i < 3 && !reported; i++)
  try {
    reported = (await call({ method: "POST", body: JSON.stringify(result) })).ok;
  } catch {}
if (!reported || !result.ok) process.exitCode = 1;
