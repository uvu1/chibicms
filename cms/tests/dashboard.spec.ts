import { test, expect } from "@playwright/test";
import { build } from "esbuild";

test("articles Overview で月移動・参加記事作成・既存記事再開", async ({ page }) => {
  const bundle = await build({
    stdin: {
      resolveDir: process.cwd(),
      loader: "tsx",
      contents: `
    import {createRoot} from 'react-dom/client'
    import client from './plugins/client'
    const ui=client().ui
    const file=location.pathname.split('/').pop()
    const load=location.pathname==='/settings' ? ui.accountSettings[0].load : file.endsWith('.md') ? ui.slots.entryActions : ui.slots.repositoryPageTop
    load().then(({default:View})=>createRoot(document.getElementById('root')).render(<View file={file} accountId="test" owner="uvu1" repo="articles" branch="drafts" page="/github/$owner/$repo/$branch/" canManage/>))
  `,
    },
    jsx: "automatic",
    bundle: true,
    outdir: "dist-test",
    write: false,
    format: "iife",
    define: {
      "process.env.NODE_ENV": '"production"',
      "import.meta.url": '"https://cms.test/dashboard.js"',
    },
  });
  const slug = "event-" + "b".repeat(32);
  const event = { title: "勉強会", start: "2027-01-01", end: "2027-01-03", allDay: true, slug };
  const articles: object[] = [];
  await page.clock.setFixedTime(new Date("2026-12-31T15:20:00Z"));
  await page.route("**/*", async (route) => {
    const req = route.request(),
      url = new URL(req.url());
    if (url.pathname === "/api/auth/chibi/pocket")
      return route.fulfill({ json: { linked: false, matches: false } });
    if (url.pathname === "/ox_content_wasm_bg.wasm")
      return route.fulfill({
        contentType: "application/wasm",
        path: "../node_modules/@ox-content/wasm/ox_content_wasm_bg.wasm",
      });
    if (url.pathname.startsWith("/api/plugins/chibi/")) {
      expect(req.headers()["x-pagescms-account"]).toBe("test");
      expect(url.searchParams.get("branch")).toBe("drafts");
      if (url.pathname.endsWith("/calendar")) return route.fulfill({ json: { events: [event] } });
      if (url.pathname.endsWith("/state"))
        return route.fulfill({
          json: { articles, jobs: [], results: [], metrics: [], publications: [] },
        });
      if (url.pathname.endsWith("/change")) {
        const body = req.postDataJSON();
        expect(body).toMatchObject({ slug, revision: "", title: "勉強会 参加記", op: "save" });
        expect(body.body).toContain("2027年1月1日");
        articles.push({ slug, meta: { title: body.title }, body: body.body, revision: "abc" });
        return route.fulfill({ json: { slug } });
      }
    }
    return route.fulfill({ contentType: "text/html", body: '<div id="root"></div>' });
  });
  const mount = async (url = "https://cms.test/github/uvu1/articles/drafts") => {
    await page.goto(url);
    await page.addStyleTag({
      content: bundle.outputFiles.find((file) => file.path.endsWith(".css"))!.text,
    });
    await page.addScriptTag({
      content: bundle.outputFiles.find((file) => file.path.endsWith(".js"))!.text,
    });
  };
  await mount("https://cms.test/settings");
  await expect(page.getByText("Pocket ID を連携")).toBeVisible();
  await mount();
  await expect(page.getByText("執筆ダッシュボード")).toBeVisible();
  await expect(page.getByText(/Pocket ID|最近の下書き/)).toHaveCount(0);
  await expect(page.getByRole("searchbox")).toHaveCount(0);
  await page.setViewportSize({ width: 360, height: 800 });
  await page.getByRole("button", { name: "翌月" }).click();
  await expect(page.getByText(/2月1日.*の予定/)).toBeVisible();
  await page.getByRole("button", { name: "前月" }).click();
  await page.getByRole("button", { name: "2027-01-02 予定あり" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  await page.getByRole("button", { name: "参加記事を書く" }).click();
  await expect(page).toHaveURL(
    "https://cms.test/github/uvu1/articles/drafts/collection/articles/entry/articles/" +
      slug +
      ".md",
  );
  await mount();
  await expect(page.getByText("参加記事を開く")).toHaveAttribute(
    "href",
    `/github/uvu1/articles/drafts/collection/articles/entry/articles/${slug}.md`,
  );
  expect(articles).toHaveLength(1);
  await page.setViewportSize({ width: 900, height: 900 });
  await page.getByText("参加記事を開く").click();
  await mount(page.url());
  await page.getByText("保存版のプレビュー・公開・分析").click();
  await mount(page.url());
  await page.getByText("媒体別プレビュー").click();
  for (const name of ["Zenn", "Qiita", "uvu1.me"]) {
    await page.getByRole("button", { name: `【${name}】` }).click();
    await expect(page.getByRole("heading", { name: "参加のきっかけ" })).toBeVisible();
  }
});
