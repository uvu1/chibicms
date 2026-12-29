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
    import {useState} from 'react'
    function Host({View}) {
      const [body,edit]=useState('## 初期表示')
      return <><textarea aria-label="本文" value={body} onChange={e=>edit(e.target.value)}/>
      <View name="articles" revision="abc" panel={document.getElementById('panel')}
        bindings={[{target:'#chibi-title',value:'仮タイトル'},{target:'#chibi-body',value:body}]}
        renderPageActions={({preview})=><button onClick={preview.toggle}>{preview.open?'編集':'プレビュー'}</button>}
        file={file} accountId="test" owner="uvu1" repo="articles" branch="drafts" page="/github/$owner/$repo/$branch/" canManage/></>
    }
    load().then(({default:View})=>createRoot(document.getElementById('root')).render(<Host View={View}/>))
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
  const slug = "sample-2026";
  const event = { title: "勉強会", start: "2027-01-01", end: "2027-01-03", allDay: true, slug };
  const articles: { slug: string; meta: { title: string }; body: string; revision: string }[] = [];
  const releases: object[] = [];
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
        if (body.op === "release") {
          releases.push(body);
          return route.fulfill({ json: { id: "mock-job" } });
        }
        expect(body).toMatchObject({ slug, revision: "", title: "勉強会 参加記", op: "save" });
        expect(body.body).toContain("2027年1月1日");
        articles.push({ slug, meta: { title: body.title }, body: body.body, revision: "abc" });
        return route.fulfill({ json: { slug } });
      }
    }
    return route.fulfill({
      contentType: "text/html",
      body: '<div id="root"></div><div id="panel"></div>',
    });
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
  await page.getByText("参加記事を開く").click();
  await mount(page.url());
  await page.getByRole("button", { name: "プレビュー" }).click();
  await expect(page.getByRole("heading", { name: "初期表示" })).toBeVisible();
  await page.getByRole("button", { name: "編集" }).click();
  await expect(page.locator("#panel")).toBeEmpty();
  await page.setViewportSize({ width: 1280, height: 900 });
  await mount(page.url());
  await expect(page.getByRole("heading", { name: "初期表示" })).toBeVisible();
  await page.getByLabel("本文").fill("## 未保存の見出し\\n\\n**強調**");
  await expect(page.getByRole("heading", { name: "未保存の見出し" })).toBeVisible();
  await expect(page.locator("#panel strong")).toHaveText("強調");
  await page.getByRole("button", { name: "公開する" }).click();
  await expect(page.getByRole("dialog")).not.toContainText("未保存の見出し");
  await expect(page.getByRole("dialog").getByText("媒体別プレビュー")).toHaveCount(0);
  await expect(page.getByRole("dialog").getByRole("article")).toHaveCount(0);
  await expect(page.getByRole("checkbox", { name: /Zenn/ })).toBeDisabled();
  await expect(page.getByText(/Zenn への公開には/)).toBeVisible();
  await expect(page.getByRole("checkbox", { name: /Qiita ·/ })).toBeEnabled();
  await page.getByRole("checkbox", { name: /uvu1.me/ }).check();
  page.once("dialog", (d) => d.accept());
  await page.getByText("公開・予約を確認").click();
  await expect(page.getByRole("status")).toContainText("受け付けました");
  expect(releases).toEqual([
    { op: "release", slug, revision: "abc", targets: ["site"], visibility: null },
  ]);
  await page.getByText("閉じる").click();
  await expect(page.getByLabel("本文")).toHaveValue(/未保存の見出し/);
  articles[0].revision = "newer";
  await page.getByRole("button", { name: "公開する" }).click();
  await expect(page.getByRole("alert")).toContainText("一致しません");
  await expect(page.getByText("公開・予約を確認")).toHaveCount(0);
});
