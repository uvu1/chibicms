# ローカル開発と Cloudflare 設定

Node はルートの `mise.toml` に従う。ルートのパッケージは共有処理と Playwright に必要。別の `cms/package-lock.json` は Pages が使う Vite/React と、旧版の Void/Vue を分離するためのもの。

```sh
mise install
mise exec -- npm ci
mise exec -- npm run typecheck # 共有ソース用の .void/tsconfig.json を生成
cd cms
mise exec -- npm ci
mise exec -- npm run migrate:local
mise exec -- npm run typecheck
mise exec -- npm run build
mise exec -- npm test
mise exec -- npx playwright install chromium
mise exec -- npm run test:e2e
mise exec -- npm run deploy:dry-run
```

`npm test` は直前の `dist/worker` を使う。変更後は必ず再ビルド。ブラウザ導入済みなら `CHROMIUM_PATH` も利用可。テストは認証情報不要。旧版はルート README 参照（Void はルート `.env` 以外の `.env.*` を拒否するのでクリーンな作業ツリーで実行）。

## 対話開発

`cms/.env.example` を同階層の `.env.local` にコピーし、`BETTER_AUTH_SECRET` と `CRYPTO_KEY` は別々に `openssl rand -base64 32` で生成。`BETTER_AUTH_URL` は開発 URL と合わせる。`mise exec -- npm run dev` で `http://127.0.0.1:3000`。ループバックの DEV のみ Access を省く。Pages ログインは省略しない。開発用 GitHub App と検証リポジトリが必要。未設定なら自動テストで検証する。DEV の独自 API はローカル D1 のサンプル、Pages 標準機能は実際の GitHub を使う。両者は同期しない。開発環境で `CHIBI_LIVE` を有効にしない。`npm run preview` はビルド済み Worker で Access が必須。

## デプロイ前の設定（手動・この変更では実行しない）

1. [公式手順](https://pagescms.org/docs/self-hosting/cloudflare/)を確認し `cms/wrangler.jsonc` の仮 ID・名前を検証用に置換。Pages 用 `DATABASE`、業務用 `DB` の独立した D1 二つ、非公開 R2 `STORAGE`。`assets.run_worker_first` は true、workers.dev とプレビュー URL は無効。Cron は毎分の予約と 00:05 UTC の集計。`PAGESCMS_DEFAULT_LANGUAGE=ja`、`PAGESCMS_REQUIRE_ACCESS_POLICY=true`。本番では DEV を使用しない。
2. Pocket ID で Access 用 OIDC クライアントを作成し、リダイレクト URI を `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback` にする。Access の IdP はこのクライアントだけ、Passkey を使用。Self-hosted application は管理ホスト全体、Allow は本人のメールのみ。例外 Bypass は `/media/*`、`/api/delivery/*`、`/api/webhook/github` だけで、API 全体には適用しない。Worker に `ACCESS_TEAM_DOMAIN=https://<team>.cloudflareaccess.com`、アプリ固有 `ACCESS_AUD`、`ACCESS_OWNER_EMAIL` を設定。Access の JWT がオリジンに渡ることを確認。
3. [GitHub App](https://pagescms.org/docs/self-hosting/github-app/) は開発と本番で分ける。`npm run setup:github-app -- --dry-run` で必要な callback と権限を確認し、登録は承認後のみ。対象リポジトリだけにインストール。Contents 読書き、Metadata と本人 Email 読み取り、標準 Actions 利用時のみ Actions 読書き。テンプレート作成権限は不要。署名付き Webhook URL は `https://<host>/api/webhook/github`。Pages のログインは GitHub。メールログインや Google ログインは設定しない。`ADMIN_EMAILS` は必要なら本人の検証済みメールだけ。管理者指定は Access の代替ではない。
4. Worker の変数・secret は下表。キーやトークンは Dashboard の Secrets または `wrangler secret put` で設定する。`.env*`、`.dev.vars*`、プレビュー用秘密を含むことがある `dist/` を共有しない。

|用途|設定|
|---|---|
|Pages|`BETTER_AUTH_URL`（HTTPS オリジン）、`BETTER_AUTH_SECRET`、`CRYPTO_KEY`、`GITHUB_APP_NAME`、`GITHUB_APP_CLIENT_ID`、`GITHUB_APP_CLIENT_SECRET`、`GITHUB_APP_ID`、`GITHUB_APP_PRIVATE_KEY`、`GITHUB_APP_WEBHOOK_SECRET`。鍵は更新時も維持。D1 では DATABASE_URL 不要。|
|業務用 GitHub App|既存の Contents・Actions 読書き installation を `CHIBI_APP_ID`、`CHIBI_APP_PKCS8`（PEM）、`CHIBI_INSTALLATION_ID` に設定。`CMS_ORIGIN` は末尾スラッシュなし、`WORKFLOW_REF=main`。`CHIBI_LIVE=true` は本番切替承認後のみ。未設定では記事・画像の変更と Cron を拒否する。|
|Google Calendar|API を有効化し対象カレンダーだけサービスアカウントに「予定の表示」で共有。`GOOGLE_CALENDAR_ID`、`GOOGLE_CALENDAR_SERVICE_EMAIL`、`GOOGLE_CALENDAR_PRIVATE_KEY`。書き込み権限・ドメイン委任は不要。|
|分析|`CF_ACCOUNT_ID`、`CF_ANALYTICS_TOKEN`、`SITE_HOST`、`GA_PROPERTY`、`GA_SERVICE_EMAIL`、`GA_PRIVATE_KEY`、`ZENN_USER`、`QIITA_TOKEN`。GA4 閲覧のみ、日付は UTC。|
|articles の Actions|variables `CHIBI_APP_ID`、`CMS_ORIGIN`、secrets `CHIBI_APP_KEY`、`QIITA_TOKEN`。OIDC の audience、workflow_ref、ref、repository、event_name を Worker で照合。|

検証後の手順は [migration.md](migration.md)。本構成では Vite の生成物 `dist/worker/wrangler.json` を明示する。ルートの Void コマンドや未ビルドの wrangler 設定で Pages を配備しない。