import { test, expect } from "@playwright/test";

test("編集・画像・プレビュー・公開・同一版の再試行", async ({ page, request }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "読まれた記事" })).toBeVisible();
  await page.getByRole("button", { name: "新規記事" }).click();
  const title = "動作確認 " + Date.now();
  await page.getByPlaceholder("記事のタイトル").fill(title);
  await page.getByPlaceholder("Vue, Cloudflare").fill("Vue, 開発");
  await page.getByRole("textbox", { name: "Markdown 本文" }).fill("## 開発サーバーの確認");
  await page.locator("input[type=file]").setInputFiles({
    name: "pixel.png",
    mimeType: "image/png",
    buffer: Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jE8sAAAAASUVORK5CYII=",
      "base64",
    ),
  });
  await expect(page.locator(".thumbs img")).toHaveCount(1);
  const editor = page.getByRole("region", { name: "本文エディタ" });
  const preview = page.getByRole("region", { name: "媒体別プレビュー" });
  expect((await editor.boundingBox())!.x).toBeLessThan((await preview.boundingBox())!.x);
  await page.getByLabel("プレビューの媒体").selectOption("qiita");
  await expect(page.getByRole("heading", { name: "開発サーバーの確認" })).toBeVisible();
  await expect(page.getByRole("status")).toHaveText("下書きを保存しました");
  await page.getByRole("button", { name: "公開", exact: true }).click();
  await page.getByLabel("Zenn", { exact: true }).check();
  await page.getByLabel("Qiita", { exact: true }).check();
  await page.getByText("開発用の失敗テスト").click();
  await page.getByLabel("失敗を再現する投稿先").selectOption("qiita");
  await page.getByRole("radio", { name: "予約公開" }).check();
  await expect(page.getByRole("button", { name: "予約を確定" })).toBeDisabled();
  await page.getByRole("radio", { name: "今すぐ公開" }).check();
  await page.getByRole("button", { name: "選択した媒体に公開" }).click();
  await expect(page.getByRole("button", { name: "再試行" })).toBeVisible();
  const state = async () => await (await request.get("/api/state")).json();
  let data = await state();
  const a = data.articles.find((a: any) => a.meta.title === title);
  const post = (payload: any) => request.post("/api/change", { data: payload });
  const updated = await post({
    op: "save",
    slug: a.slug,
    title,
    body: "新版",
    revision: a.revision,
  });
  expect(updated.ok()).toBeTruthy();
  expect(
    (
      await post({ op: "save", slug: a.slug, title, body: "古い編集", revision: a.revision })
    ).status(),
  ).toBe(409);
  await page.getByRole("button", { name: "再試行" }).click();
  await expect(page.getByRole("button", { name: "再試行" })).toHaveCount(0);
  data = await state();
  expect(
    data.publications.filter((p: any) => p.slug === a.slug).map((p: any) => p.revision),
  ).toEqual([a.revision, a.revision]);
  const rev = (await updated.json()).revision;
  const scheduled = await post({
    op: "release",
    slug: a.slug,
    revision: rev,
    targets: ["site"],
    due: new Date(Date.now() + 2500).toISOString(),
  });
  expect(scheduled.ok()).toBeTruthy();
  const final = await post({
    op: "save",
    slug: a.slug,
    title,
    body: "予約後の編集",
    revision: rev,
  });
  const latest = (await final.json()).revision;
  await expect
    .poll(
      async () =>
        (await state()).publications.find((p: any) => p.slug === a.slug && p.target === "site")
          ?.revision,
      { timeout: 12000 },
    )
    .toBe(latest);
  await page.getByRole("button", { name: "分析", exact: true }).click();
  await expect(page.locator("tbody tr")).toHaveCount(30);
  expect(errors).toEqual([]);
});

test("自動保存の応答待ちに編集した本文も次の版に保存する", async ({ page, request }) => {
  let resume!: () => void;
  const hold = new Promise<void>((resolve) => {
    resume = resolve;
  });
  const saves: any[] = [];
  await page.route("**/api/change", async (route) => {
    saves.push(route.request().postDataJSON());
    if (saves.length === 1) await hold;
    await route.continue();
  });
  await page.goto("/");
  await page.getByRole("button", { name: "新規記事" }).click();
  await page.getByPlaceholder("記事のタイトル").fill("自動保存 " + Date.now());
  await expect.poll(() => saves.length).toBe(1);
  try {
    await page.getByRole("textbox", { name: "Markdown 本文" }).fill("保存中に追記した本文");
    await page.getByPlaceholder("Vue, Cloudflare").fill("執筆");
  } finally {
    resume();
  }
  await expect(page.getByRole("status")).toHaveText("下書きを保存しました", { timeout: 10000 });
  const notice = page.getByRole("status");
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    const bounds = (await notice.boundingBox())!;
    expect(bounds.y).toBeLessThan(24);
    expect(Math.abs(width - bounds.x - bounds.width)).toBeLessThan(24);
  }
  await expect(notice).toBeHidden({ timeout: 6000 });
  expect(saves).toHaveLength(2);
  expect(saves[1].revision).toBeTruthy();
  const state = await (await request.get("/api/state")).json();
  const article = state.articles.find((a: any) => a.slug === saves[0].slug);
  expect(article.body).toBe("保存中に追記した本文");
  expect(article.meta.topics).toEqual(["執筆"]);
});

test("スマートフォン幅で記事を検索し、タグで絞り込める", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "メニュー" }).click();
  await page.getByRole("button", { name: "記事一覧", exact: true }).click();
  await page.getByRole("combobox", { name: "タグ", exact: true }).selectOption("Markdown");
  await page.getByRole("textbox", { name: "検索" }).fill("暮らす");
  await expect(page.getByRole("button", { name: /Markdown と暮らす/ })).toBeVisible();
  await page.getByRole("button", { name: /Markdown と暮らす/ }).click();
  const editor = await page.getByRole("region", { name: "本文エディタ" }).boundingBox();
  const preview = await page.getByRole("region", { name: "媒体別プレビュー" }).boundingBox();
  expect(editor!.y + editor!.height).toBeLessThanOrEqual(preview!.y);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("公開カレンダーで翌月の予約から記事の公開設定を開く", async ({ page, request }) => {
  const article = (await (await request.get("/api/state")).json()).articles[0];
  const now = new Date(),
    due = new Date(now.getFullYear(), now.getMonth() + 1, 3, 12);
  const response = await request.post("/api/change", {
    data: {
      op: "release",
      slug: article.slug,
      revision: article.revision,
      targets: ["site", "qiita"],
      due: due.toISOString(),
    },
  });
  expect(response.ok()).toBeTruthy();
  const { id } = await response.json();
  try {
    await page.goto("/");
    const calendar = page.getByRole("complementary", { name: "公開カレンダー" });
    await calendar.getByRole("button", { name: "次の月" }).click();
    await calendar
      .getByRole("button", { name: /3日.*予約[1-9]/ })
      .first()
      .click();
    await calendar
      .getByRole("button", { name: new RegExp("uvu1.me・Qiita") })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "公開設定", exact: true })).toBeVisible();
    await expect(
      page.getByRole("heading", { name: article.meta.title, exact: true }),
    ).toBeVisible();
  } finally {
    await request.post("/api/change", { data: { op: "cancel", id } });
  }
});

test("現地の日付と経過率が年明けに更新される", async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 31, 12) });
  await page.goto("/");
  const card = page.getByRole("region", { name: "日付と経過率" });
  await expect(card.getByText("31日", { exact: true })).toBeVisible();
  await expect(card.getByRole("progressbar", { name: "今日の経過率" })).toHaveAttribute(
    "aria-valuenow",
    "50",
  );
  await page.clock.fastForward("12:00:00");
  await expect(card.getByText("2027年 1月")).toBeVisible();
  for (const label of ["今日", "今月", "今年"]) {
    await expect(card.getByRole("progressbar", { name: label + "の経過率" })).toHaveAttribute(
      "aria-valuenow",
      "0",
    );
  }
});

test("Google Calendar のイベントから参加記を保存して再開する", async ({ page }) => {
  const slug = "event-" + Date.now();
  let resume!: () => void;
  const pending = new Promise<void>((resolve) => { resume = resolve; });
  await page.route("**/api/state", async (route) => {
    await pending;
    await route.continue();
  });
  await page.route("**/api/calendar?*", (r) =>
    r.fulfill({
      json: {
        mode: "connected",
        events: [
          { slug, title: "技術交流会", allDay: true, start: "2026-12-04", end: "2026-12-06" },
        ],
      },
    }),
  );
  await page.clock.install({ time: new Date(2026, 11, 5, 12) });
  await page.goto("/");
  try {
    await expect(page.getByText("公開予約を読み込み中…")).toBeVisible();
    await expect(page.getByText("技術交流会", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "参加記事を書く" })).toBeDisabled();
  } finally {
    resume();
  }
  await page.getByRole("button", { name: "参加記事を書く" }).click();
  await expect(page.getByPlaceholder("記事のタイトル")).toHaveValue("技術交流会 参加記");
  await expect(page.getByRole("textbox", { name: "Markdown 本文" })).toContainText(
    "開催日：2026年12月4日",
  );
  await page.getByRole("button", { name: "下書き保存" }).click();
  await expect(page.getByRole("status")).toHaveText("下書きを保存しました");
  await page.getByRole("button", { name: "ダッシュボード" }).click();
  await page.getByRole("button", { name: "参加記事を開く" }).click();
  await expect(page.getByPlaceholder("記事のタイトル")).toHaveValue("技術交流会 参加記");
});

test("サイトのフォントと動きを反映し、動きを減らす設定に従う", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/");
  const card = page.locator(".feature");
  await expect(card).toHaveCSS("animation-name", "workspace-enter");
  await expect(page.locator(".brand")).toHaveCSS("font-family", /Space Grotesk/);
  await expect(card).toHaveCSS("font-family", /Zen Kaku Gothic New/);
  expect(
    await page.evaluate(async () => {
      const loaded = await Promise.all([
        document.fonts.load('700 24px "Space Grotesk"', "CMS"),
        document.fonts.load('400 16px "Zen Kaku Gothic New"', "記事"),
      ]);
      return loaded.every(
        (faces) => faces.length > 0 && faces.every((face) => face.status === "loaded"),
      );
    }),
  ).toBe(true);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(card).toHaveCSS("animation-name", "none");
});

test("掲載状態と検索を組み合わせ、媒体別の未反映を確認できる", async ({ page }) => {
  await page.route("**/api/state", async (route) => {
    const response = await route.fetch();
    const data = await response.json();
    const article = data.articles.find((a) => a.slug === "building-chibi-cms");
    data.publications.find((p) => p.slug === article.slug && p.target === "site").revision = "old";
    await route.fulfill({ json: data });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "記事一覧", exact: true }).click();
  const list = page.getByRole("region", { name: "記事ライブラリ" });
  await list.getByRole("button", { name: /^更新あり/ }).click();
  await list.getByRole("textbox", { name: "検索" }).fill("building-chibi-cms");
  const article = list.getByRole("button", { name: /小さな CMS をつくる/ });
  await expect(article).toContainText("uvu1.me未反映");
  await list.getByRole("textbox", { name: "検索" }).fill("該当なしの検索語");
  await list.getByRole("button", { name: "絞り込みを解除" }).click();
  await expect(article).toBeVisible();
  await expect(list.getByRole("button", { name: /^すべて/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
});

test("Vim での編集とプレビュー、入力設定の保持", async ({ page }) => {
  await page.goto("/");
  const newArticle = page.getByRole("button", { name: "新規記事" });
  await newArticle.click();
  const editor = page.getByRole("textbox", { name: "Markdown 本文" });
  const toggle = page.getByRole("checkbox", { name: "Vim モード" });
  await editor.fill("## First");
  await toggle.check();
  await editor.press("Escape");
  await editor.press("o");
  await page.keyboard.insertText("## Second");
  await editor.press("Escape");
  const heading = page.getByRole("heading", { name: "Second", exact: true });
  await expect(heading).toBeVisible();
  await editor.press("d");
  await editor.press("d");
  await expect(heading).toHaveCount(0);
  await editor.press("u");
  await expect(heading).toBeVisible();
  await page.getByPlaceholder("記事のタイトル").fill("Vim 編集テスト");
  await page.getByRole("button", { name: "下書き保存" }).click();
  await expect(page.getByRole("status")).toHaveText("下書きを保存しました");
  await page.reload();
  await newArticle.click();
  await expect(toggle).toBeChecked();
  await toggle.uncheck();
  await editor.fill("通常入力");
  await expect(editor).toHaveText("通常入力");
});
