import { importPKCS8, SignJWT } from "jose";
import { validSlug } from "../shared/articles.ts";
export type Bindings = Record<string, any>;
export class Problem extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}
export function check(condition: unknown, message: string, status = 400): asserts condition {
  if (!condition) throw new Problem(status, message);
}
export function b64(bytes: Uint8Array) {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}
export const encode = (s: string) => b64(new TextEncoder().encode(s));
export const bytes = (base64: string) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
export function github(env: Bindings) {
  const repo = env.ARTICLES_REPO || "uvu1/articles",
    branch = env.DRAFT_BRANCH || "drafts";
  let token: Promise<string> | undefined;
  async function issue() {
    const now = Math.floor(Date.now() / 1000);
    const key = await importPKCS8(env.GITHUB_APP_PKCS8.replace(/\\n/g, "\n"), "RS256");
    const jwt = await new SignJWT({ iss: env.GITHUB_APP_ID })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuedAt(now - 30)
      .setExpirationTime(now + 540)
      .sign(key);
    const response = await fetch(
      "https://api.github.com/app/installations/" + env.GITHUB_INSTALLATION_ID + "/access_tokens",
      { method: "POST", headers: { Authorization: "Bearer " + jwt, "User-Agent": "chibicms" } },
    );
    check(response.ok, "GitHub App 認証に失敗しました", 502);
    return ((await response.json()) as any).token;
  }
  async function request(path: string, options: RequestInit = {}) {
    token ??= issue();
    return fetch("https://api.github.com" + path, {
      ...options,
      headers: {
        Authorization: "Bearer " + (await token),
        "User-Agent": "chibicms",
        "Content-Type": "application/json",
        ...options.headers,
      },
    });
  }
  async function json(path: string, options: RequestInit = {}) {
    const response = await request(path, options);
    check(response.ok, "GitHub リクエストに失敗しました (" + response.status + ")", 502);
    return response.status === 204 ? {} : ((await response.json()) as any);
  }
  const base = "/repos/" + repo;
  async function file(path: string, ref = branch) {
    const r = await request(
      base +
        "/contents/" +
        path.split("/").map(encodeURIComponent).join("/") +
        "?ref=" +
        encodeURIComponent(ref),
    );
    if (r.status === 404) return null;
    check(r.ok, "GitHub ファイルを読み込めません", 502);
    const data = (await r.json()) as any;
    const content =
      data.encoding === "base64"
        ? data.content
        : (await json(base + "/git/blobs/" + data.sha)).content;
    return { sha: data.sha, data: bytes(content) };
  }
  async function head() {
    return (await json(base + "/git/ref/heads/" + encodeURIComponent(branch))).object.sha as string;
  }
  async function save(
    slug: string,
    expected: string,
    source: string,
    images: Record<string, string>,
  ) {
    const parent = await head();
    const original = await file("articles/" + slug + ".md", parent);
    check(
      (original?.sha || "") === expected,
      "Git 側で記事が更新されました。再読み込みしてください。",
      409,
    );
    const input = {
      branch: { repositoryNameWithOwner: repo, branchName: branch },
      expectedHeadOid: parent,
      message: { headline: "記事の下書きを保存" },
      fileChanges: {
        additions: [
          { path: "articles/" + slug + ".md", contents: encode(source) },
          ...Object.entries(images).map(([name, contents]) => ({
            path: "images/" + name,
            contents,
          })),
        ],
      },
    };
    const result = await json("/graphql", {
      method: "POST",
      body: JSON.stringify({
        query:
          "mutation($input:CreateCommitOnBranchInput!){createCommitOnBranch(input:$input){commit{oid}}}",
        variables: { input },
      }),
    });
    check(
      result.data?.createCommitOnBranch?.commit?.oid,
      "保存できませんでした。ブランチの更新と権限を確認してください。",
      409,
    );
    return result.data.createCommitOnBranch.commit.oid as string;
  }
  async function directory(ref: string, path: string) {
    const [owner, name] = repo.split("/");
    const result = await json("/graphql", {
      method: "POST",
      body: JSON.stringify({
        query:
          "query($owner:String!,$name:String!,$expression:String!){repository(owner:$owner,name:$name){object(expression:$expression){... on Tree{entries{name oid object{... on Blob{text}}}}}}}",
        variables: { owner, name, expression: ref + ":" + path },
      }),
    });
    check(!result.errors, "GitHub のディレクトリを読み込めません", 502);
    return new Map<string, { source: string; revision: string }>(
      (result.data.repository.object?.entries || [])
        .filter((e: any) => typeof e.object?.text === "string")
        .map((e: any) => [e.name, { source: e.object.text, revision: e.oid }]),
    );
  }
  async function articles() {
    const commit = await head(),
      entries = await directory(commit, "articles");
    const articles = Array.from(entries)
      .filter(([path]) => path.endsWith(".md") && validSlug(path.slice(0, -3)))
      .map(([path, entry]) => ({ slug: path.slice(0, -3), ...entry, commit, updated: "" }));
    const [owner, name] = repo.split("/");
    for (let start = 0; start < articles.length; start += 30) {
      const group = articles.slice(start, start + 30);
      // Filenames are already limited to valid slugs.
      const fields = group
        .map((a, i) => `a${i}:history(first:1,path:"articles/${a.slug}.md"){nodes{committedDate}}`)
        .join(" ");
      const result = await json("/graphql", {
        method: "POST",
        body: JSON.stringify({
          query:
            "query($owner:String!,$name:String!,$oid:GitObjectID!){repository(owner:$owner,name:$name){object(oid:$oid){... on Commit{" +
            fields +
            "}}}}",
          variables: { owner, name, oid: commit },
        }),
      });
      group.forEach(
        (a, i) =>
          (a.updated = result.data?.repository?.object?.["a" + i]?.nodes[0]?.committedDate || ""),
      );
    }
    return articles.sort((a, b) => b.updated.localeCompare(a.updated));
  }
  return {
    async assertPrivateDraftBranch() {
      check(
        !["main", "zenn-published"].includes(branch),
        "下書き専用のブランチを指定してください",
        409,
      );
      const info = await json(base);
      check(info.private === true, "下書きの保存には private リポジトリが必要です", 409);
    },
    file,
    save,
    articles,
    head,
    directory,
    dispatch: async (id: string) => {
      await json(base + "/actions/workflows/chibicms.yml/dispatches", {
        method: "POST",
        body: JSON.stringify({ ref: env.WORKFLOW_REF || "main", inputs: { attempt: id } }),
      });
    },
  };
}
