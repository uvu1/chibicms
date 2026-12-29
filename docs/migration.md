# 移行手順と中止条件

**状態：ローカル検証段階。旧版は削除せず、他 repo、Cloudflare、記事の変更なし。** 切替は下記を人手で確認してから行う。

## 原稿と他リポジトリ

- `uvu1/articles` の private 設定を確認。既存の `drafts`、`main`、`zenn-published` をそのまま使う。drafts にだけ `config/articles/.pages.yml` を `.pages.yml` として配置する変更を別 PR でレビュー。ブランチ全体を main にマージしない。GitHub の保護ルールでも Pages の通常編集から公開ブランチへの書き込みを防ぐ。
- `articles/<slug>.md`（英小文字・数字・`_`・`-` の1〜50文字、Zenn へ公開する場合は12文字以上）を維持。下の一括変換後、新規・既存とも「下書き」の同じフォームで編集する。パス変更・削除は無効。画像は `images/` 直下、英数字と `_.-` のファイル名（png/jpg/jpeg/webp/gif）。ローカル画像の引用は Markdown の `/images/…` とする。`qiita-meta/<slug>.json` は移動しない。
- articles の既定ブランチへ `delivery/chibicms.yml` → `.github/workflows/chibicms.yml`、`delivery/{chibicms-deliver.mjs,publisher.ts}` → `scripts/` を **セットで** 提案。Bun と固定 Qiita CLI が必要。`uvu1/uvu1.me` は Astro の siteSlug と既存通知、gitlink を確認。必要な場合のみ `delivery/site-private-articles.patch` をレビューし `ARTICLES_READ_TOKEN` を設定。Zenn の対象は zenn-published。main や Zenn の履歴に非公開素材を混ぜない。

## 一括変換

`drafts` から専用の作業ブランチを作成し、クリーンな非公開コピーで実施。`cms/` から以下を実行する。パッチには非公開原稿が含まれるため公開 PR や CI に添付しない。

```sh
repo=/absolute/path/to/private-articles-copy
mkdir -p -m 700 .data
patch="$PWD/.data/normalize.patch"
mise exec -- npm run articles -- "$repo/articles" --patch "$patch"
# 要変換 0 件ならパッチは作られない。以下の apply は省略。
git -C "$repo" apply --check "$patch"
git -C "$repo" apply "$patch"
git -C "$repo" diff -- articles
mise exec -- npm run articles -- "$repo/articles"
cp ../config/articles/.pages.yml "$repo/.pages.yml"
```

最終チェックは未変換があれば終了コード 1。全件検証前に原稿を書き換えず、既存パッチも上書きしない。変換と設定を同じ drafts 宛て PR にまとめる。適用前に原稿が変更されたら最新のコピーで別名のパッチを再生成する。元に戻す場合はこの非公開 PR のコミットを revert し、旧設定と対応する Worker を組み合わせる。変換で Git blob SHA が変わるため、公開済み記事も未反映になる場合がある。公開ブランチへ一括反映しない。予約がある場合は実行時に変換版が使われるため先に確認する。

調査時は YAML の単純再出力で 5 件、フォームの項目順と未管理キーのマージを含めると 7 件全件が変換対象。2 件は本文先頭の空行も 1 行減る。`article_slug`、`pin`、`published`、`draft` などフォーム外のキーは `merge: true` で存在と値を維持。未設定の boolean に false を追加しない。変換ツールはメタデータ値、本文（先頭空行 1 行の除去以外）、再保存の一致を検査する。YAML コメントや引用符は変化し得るので必ず diff を確認する。ブラウザ・実 GitHub 経由の保存差分と競合検出は別途ステージングで確認する。

## ステージング → 本番（別承認）

1. [設定](deployment.md)と全テストを実施。既存 DB・R2・原稿・Worker バージョン・ルート・Cron・環境設定を控える。運用データのない独立 D1/R2、テスト用 App と非公開コピーを使う。独自機能は `uvu1/articles` 固定のため、別名コピーでは `cms/plugins` の座標とテストも検証ブランチだけ変更する。配信はモック。`CHIBI_LIVE` は設定しない。状態取得は DB に初期記録するので既存 DB に接続しない。
2. 承認後に Pages の空の D1 に `npm run migrate:remote`。既存の業務 DB は `db/migrations` の適用履歴と実スキーマを比較する。Void と Wrangler の migration 台帳が異なるので既存 DB に初期 SQL を再適用しない。空の業務 DB のみ `npx wrangler d1 migrations apply DB --remote`。R2 は既存公開パスを維持する。`npm run build`、`npm run deploy:dry-run` 後、対象 ID を再確認してから手動で `npx wrangler deploy -c dist/worker/wrangler.json`。本番と検証で名前・IDを分離。
3. 検証ホストで Passkey、他人拒否、標準ログイン、管理権限、GitHub webhook、カレンダーと既存下書き、同時更新、プレビュー、画像 URL を確認。書き込み試験はテスト用 App・モック先だけに限定し、別ビルドで実施。D1 上の予約・失敗・Qiita ID・集計と公開ブランチを照合。未検証なら本番移行しない。
4. 切替時は旧 UI を停止し予約の受付を止める。進行中の Actions と running をゼロにして旧 Cron を停止。旧 CI の main デプロイが再びルートを奪わないよう無効化または変更する。新 Worker の DB/R2 を確認し、同じ本番ホストと `CMS_ORIGIN` に揃え Access 例外込みでルートを移す。**同じ DB に新旧 Cron を同時接続しない**。最後に `CHIBI_LIVE=true`。公開を伴わない読み取りと次回 Cron のログを確認する。

## ロールバック

新規操作を止め `CHIBI_LIVE` を解除し、配信結果の応答を待つ。未完了なら原稿・画像・attempt・Qiita ID を照合し、進行中の投稿を二重に発行しない。旧バージョン、旧 Access アプリ、ルート、旧 Cron と CI を復元する。新旧で DB の更新があれば先に差分を照合する。Pages 用 DATABASE は別に保管し、旧 DB に戻さない。Git 履歴の巻き戻し、投稿削除、R2 削除を自動化しない。復旧後に本人ログインと公開画像の取得を確認する。

## 残る制約

実 OAuth と GitHub App、実 Google・各媒体・Analytics、配備後の Cron は未検証。新 UI の Playwright はモック API に対する dashboardTop 単体であり Pages 全体のログインから Git 保存までは含まない。予約や配信結果の再取得は画面の「再読み込み」を使う。新 UI に移していない機能と API の依存は [対応表](architecture.md) 参照。