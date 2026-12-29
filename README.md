# Chibi CMS

`uvu1/articles` の Markdown を編集し、個人サイト・Zenn・Qiita に記事単位で公開する個人用 CMS。画面構成と公開ルールは [初版仕様](SPEC.md) にまとめている。

## Pages CMS 版（移行候補・未切り替え）

[単一 Worker の設計と対応表](docs/architecture.md) · [開発・環境変数](docs/deployment.md) · [移行と復旧](docs/migration.md) · [プラグイン保守](docs/plugins.md)

`cms/` は Pages CMS 3.11.0 をベースにした日本語 UI。Pocket ID + Cloudflare Access と Pages の標準ログインを併用する。[既存記事の一括変換](docs/migration.md#一括変換)後、新規・既存とも「下書き」の標準フォームでタイトル、タグ、Markdown 本文などを編集できる。[articles の Overview](https://cms.uvu1.me/github/uvu1/articles/drafts) にカレンダーと媒体別公開を表示する。初回は GitHub でログインし、アカウント設定 → Pocket ID の「Pocket ID を連携」を承認すると次回から Access で自動ログインできる。設定例は [articles 用 .pages.yml](config/articles/.pages.yml)。

```sh
mise install
mise exec -- npm ci
mise exec -- npm run typecheck # 共有ソース用の .void/tsconfig.json も生成
mise exec -- npm ci --prefix cms
mise exec -- npm run migrate:local --prefix cms
mise exec -- npm run typecheck --prefix cms
mise exec -- npm run build --prefix cms
mise exec -- npm test --prefix cms
```

以下は旧版の開発・復旧手順。`npm run dev` と `npm run dev --prefix cms` は別のアプリで、main の既存デプロイは旧版のまま。

## 開発サーバー（旧版）

```sh
mise install
mise exec -- npm ci
mise exec -- npm run dev
```

[http://127.0.0.1:5173](http://127.0.0.1:5173) を開く。Node.js のバージョンは `mise.toml` で固定している。ローカル開発では本人認証をループバックに限って省略し、サンプル原稿と閲覧数を投入する。下書き、公開結果、予約、画像は Void のローカル D1・R2 に保存する。GitHub・公開サービスへの通信と投稿は本番用アダプターが担当する。

### 操作確認

1. ダッシュボードから記事を開く。「分析」で直近30日の閲覧数を確認する。
2. 「新規記事」でタイトルと本文を入力する。画像を貼り付け、「プレビュー」で媒体を切り替える。タイトルが入力されていれば、最後の編集から2秒後に下書きが自動保存される。「下書き保存」で即時保存もできる。
3. 「公開」で投稿先を選ぶ。「開発用の失敗テスト」で1媒体を指定して即時公開すると、その媒体だけ失敗する。原稿を編集した後でも「再試行」は最初の版を使う。
4. 「予約公開」で未来の日時を選び、予約後に下書きを更新する。開発時は画面を開いている間の再読み込み（15秒ごと）、または次に画面を開いた時点で期限に達した予約を処理する。本番では毎分の Cron が実行する。
5. 同じ記事を2タブで開き、それぞれ異なる編集を保存する。先に保存された版を後から古いタブで上書きしようとすると競合が表示される。

### ローカル結合テスト

初回は上の開発サーバー手順にある `mise install` と `mise exec -- npm ci` を実行する。その後は次のコマンドだけで、専用サーバーの起動からテスト、停止まで実行できる。

```sh
mise exec -- npm run test:integration
```

テストは HTTP API 経由で画像付き原稿を保存し、公開前の画像が公開 URL で取得できないこと、Zenn だけを選んで公開すると D1 にその版が記録され、R2 から元の画像を取得できることを検証する。配信にはローカル実装を使うため、ブラウザや外部サービスの認証情報は不要。

E2E と同じ専用ポート・テストストレージを使うので、両者は順番に実行する。結合テストは毎回新しい記事 ID を使い、テストデータを残したまま再実行できる。

### 自動テスト

```sh
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run build
nix shell nixpkgs#chromium --command sh -c 'CHROMIUM_PATH="$(command -v chromium)" mise exec -- npm run test:e2e'
```

E2E テストは 127.0.0.1:5174 に専用の開発サーバーを起動し、終了時に停止する。通常の開発データは `.void/local`、テストデータは `.void/e2e` に保存する。すでに Chromium がある場合は `CHROMIUM_PATH` にその実行ファイルを指定できる。

## 本番接続の構成

Vue 3 と CodeMirror 6 が執筆画面を担当する。プレビューは媒体別 Markdown 変換の後に Ox Content の WASM 版で描画する。Void SDK の API が認証・GitHub・D1・R2 を扱い、GitHub Actions は Worker が確定した原稿を受け取って投稿する。

| 項目 | 接続設定 |
| --- | --- |
| 本人認証 | Cloudflare Access のセルフホスト型アプリで管理ホストを保護し、Pocket ID（OIDC）を唯一の IdP として本人のメールだけを Allow にする。Worker に `ACCESS_TEAM_DOMAIN`（https:// 付き）、アプリの `ACCESS_AUD`、`ACCESS_OWNER_EMAIL` を設定する。 |
| 原稿 | GitHub App を記事 repo にインストールし Contents と Actions の読み書き権限を付ける。Worker に `GITHUB_APP_ID`、`GITHUB_INSTALLATION_ID`、PEM 形式の PKCS#8 秘密鍵 `GITHUB_APP_PKCS8` を登録する。 |
| ブランチ | 記事 repo の既定は `uvu1/articles`。既存原稿から `drafts` を用意する。サイト公開は `main`、Zenn の GitHub 連携は `zenn-published` に向ける。これらのブランチは事前に用意する。 |
| 配信 | Worker と記事 repo の Actions 変数 `CMS_ORIGIN` に同じ HTTPS オリジンを指定する。R2 は非公開のまま使用し、配信用にコピーした画像だけを Worker の `/media/` 経由で返す。 |
| Actions | 記事 repo の `.github/workflows/chibicms.yml` に [ワークフロー](delivery/chibicms.yml)、`scripts/chibicms-deliver.mjs` に [投稿処理](delivery/chibicms-deliver.mjs)、`scripts/publisher.ts` に [配送先判定](delivery/publisher.ts) を配置する。Actions 変数に `CHIBI_APP_ID`、Secrets に `CHIBI_APP_KEY` と `QIITA_TOKEN` を登録する。ワークフローは GitHub OIDC で Worker に結果を返す。 |
| 日次集計 | 個人サイト用に `CF_ACCOUNT_ID`、`CF_ANALYTICS_TOKEN`、`SITE_HOST`、Zenn 用に `GA_PROPERTY`、`GA_SERVICE_EMAIL`、`GA_PRIVATE_KEY`、`ZENN_USER`、Qiita 用に本人の `QIITA_TOKEN` を Worker に設定する。GA4 プロパティにはサービスアカウントの閲覧権限を付ける。日付を揃えるには GA4 プロパティのタイムゾーンを UTC に設定する。 |

D1 の定義は [db/schema.ts](db/schema.ts)、SQL は [db/migrations](db/migrations) にある。公開ブランチの初期状態と既存の `qiita-meta` から対応付けを取り込む。サイト・Zenn の公開成功は GitHub への原稿反映までを示し、各サイトのデプロイ完了は連携先で確認する。Qiita は CLI が返した記事 ID と公開範囲を保存する。

## Google Calendar の予定から参加記事を書く

ダッシュボードのカレンダーで日付を選び、Google Calendar のイベントから「参加記事を書く」を押すと、イベント名と開催日の入った原稿が開く。「下書き保存」後は同じ予定から「参加記事を開く」で執筆を再開できる。終日・複数日・繰り返しの予定に対応する。

1. Google Cloud のプロジェクトで Google Calendar API を有効にし、サービスアカウントを用意する。
2. Google Calendar の共有設定で対象カレンダーをそのサービスアカウントのメールアドレスに共有し、「予定の表示（すべての予定の詳細）」を許可する。
3. カレンダーの設定にあるカレンダー ID を `GOOGLE_CALENDAR_ID` に、サービスアカウントの `client_email` と `private_key` をそれぞれ `GOOGLE_CALENDAR_SERVICE_EMAIL` と `GOOGLE_CALENDAR_PRIVATE_KEY` に設定する。ローカルでは Git 管理外の `.env`、本番では Worker のサーバー側シークレットを使う。ローカルは設定後に開発サーバーを再起動する。
4. ダッシュボードでイベントのある月と日を選ぶ。開発環境で3項目とも未設定なら当日のサンプル予定が表示される。

API は予定の読み取り専用スコープを使い、表示月に重なる予定を取得する。原稿に取り込むのはイベント名と開催日。参加者リストや会議 URL は取得しない。[Google Calendar API](https://developers.google.com/workspace/calendar/api/v3/reference/events/list)・[サービスアカウント認証](https://developers.google.com/identity/protocols/oauth2/service-account)

### CMS の CI/CD

[GitHub Actions](.github/workflows/workers.yml) は `main` 宛ての PR と `main` への push で単体テスト、型チェック、ビルド、ローカル結合テストを実行する。`main` への push または `main` を指定した手動実行では、検証が通った後に Void が Worker `chibicms` をデプロイし、未適用の D1 マイグレーションを適用する。

CMS repo の Actions secret に `CLOUDFLARE_API_TOKEN` を登録する。Worker・D1・R2 とカスタムドメインに必要な権限を対象アカウント・ゾーンに付与する。複数アカウントを扱うトークンでは Actions variable に `CLOUDFLARE_ACCOUNT_ID` も指定する。Cloudflare Access でデプロイの確認用 URL を保護している場合は、Access ポリシーで許可したサービス用の `CF_ACCESS_CLIENT_ID` と `CF_ACCESS_CLIENT_SECRET` を Actions secrets に登録する。

既存ドメインの切り替え前は、初回 push より先に Actions variable `CHIBI_BEFORE_CUTOVER` を `1` に設定する。未設定では `cms.uvu1.me` がデプロイ対象に含まれる。

### 初回の本番切り替え

1. サイト repo の Actions secret `ARTICLES_READ_TOKEN` に、記事 repo だけを対象とする Contents 読み取り専用トークンを登録する。[サイト CI の変更差分](delivery/site-private-articles.patch) はサイト repo のルートで `git apply --check <パッチのパス>` してレビューできる。CI は gitlink のコミット、デプロイは記事の main を取得する。差分の適用後、CI とサイトビルドの成功を確認してから private 化する。fork 由来の PR にはこの secret が渡らないため、この private 記事を含むビルドには権限のあるブランチを使う。
2. 記事 repo の公開範囲を private にしてから、現在の原稿を基点に `drafts` と `zenn-published` を用意する。Zenn のダッシュボードで連携ブランチを確認する。CMS による本番の下書き保存は、保存先が private で、かつ公開用ブランチと別である場合に許可される。
3. 記事 repo の既定ブランチに上記の配信用ファイルを配置し、Actions の設定を登録する。個人サイトへの既存の更新通知ワークフローは引き続き使用する。
4. `cms.uvu1.me` の既存画面の接続先と復旧方法を控える。Cloudflare 側で Worker 名 `chibicms` が利用可能であることを確認する。初回のデプロイ承認後に `CHIBI_BEFORE_CUTOVER=1 mise exec -- npm exec -- void deploy --platform cloudflare` を実行すると、新しい Worker の workers.dev URL で動作を確認できる。Void が D1・R2 とマイグレーションを扱う。
5. Cloudflare Zero Trust に Pocket ID を OpenID Connect プロバイダーとして登録する。Pocket ID のリダイレクト URI は Access が指定する `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`。Access アプリのホストに検証用 URL を含め、本人ログイン・既存記事の読み込み・`drafts` への保存を確認する。公開画像の `/media/*` と GitHub OIDC コールバックの `/api/delivery/*` には、より具体的なパスの Access アプリで Bypass を設定する。
6. 本番ホストを同じ Access アプリに追加し、上記のパス例外も設定してからドメインを切り替える。Worker と Actions の `CMS_ORIGIN` を `https://cms.uvu1.me` に揃え、`mise exec -- npm exec -- void deploy --platform cloudflare` でカスタムドメインを適用する。本番 URL でログインと下書きの再読込を確認する。
