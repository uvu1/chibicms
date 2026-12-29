# 構成と採否

[Pages CMS 3.11.0](https://github.com/pages-cms/pages-cms/tree/048d916810919a8dfc692e55afe25cabf15a4581) を npm で固定。`cms/` は公式 Cloudflare テンプレートを基にした別ビルドで、Pages 本体のコピーや fork はない。本番候補は **単一 Worker**。旧 Vue/Void アプリを同時に動かす必要はない。既存 CI の main デプロイはまだ旧版。

```text
Pocket ID → Cloudflare Access → worker.ts (JWT) → Pages CMS (GitHub ログイン)
                                                    ├─ 標準編集 → private articles:drafts
                                                    └─ chibi(manager) → 原稿・公開・予定・分析
Cron → tick / collect → DB + STORAGE → GitHub Actions (attempt ID)
POST /api/webhook/github → Pages の署名検証
/api/delivery/:id → Actions OIDC     /media/:commit/:name → 公開済み R2 オブジェクト
```

`DATABASE` は Pages の認証・キャッシュ。既存の `DB` は jobs/attempts/publications/metrics/imports。双方に user 等があるため同じ D1 にしない。正本は Git。既存公開の初回取り込みは `server/imports.ts` が main の siteSlug、zenn-published の published、drafts の qiita-meta を参照する。公開先の既存 URL と Qiita ID は D1 に保持する。

|旧機能|新しい担当|
|---|---|
|一覧・記事編集・競合|Pages collection `articles` の構造化更新と SHA。Neovim と同じ drafts。|
|新規・Frontmatter・タグ|既存記事も新規と同じフォーム。設定外のメタデータは `settings.content.merge` で保持。タイトル、タグ、slug 検索も dashboardTop に置く。|
|画像|Pages 標準 Git media。`images/` 直下、参照は `/images/name.png`。公開配信のみ R2。|
|本人認証|Access + Pocket ID の後に Pages 標準 GitHub ログイン。Pages の言語設定で日本語を選ぶ。|
|カレンダー|dashboardTop、Google events.readonly、既存の JWT サービスアカウント処理。|
|予約・部分失敗・最近の下書き・ランキング|dashboardTop と既存の D1 集計。Cron で更新。|
|媒体別プレビュー・公開状態・30日分析|保存済み記事の entryActions からダッシュボード。未保存のライブプレビューではない。|
|投稿・更新・再試行|Worker が変換し GitHub Actions が送信。標準 Actions は不使用。|
|Vim 設定・独自の自動保存・掲載取り下げ画面|旧 UI 固有。新 UI には未移植。取り下げ API は残る。|

## 認証案

- **A（採用）** Access の Allow は Pocket ID の本人メールだけ。Worker でも `server/access.ts` で固定チームの JWKS、RS256、iss、aud、exp、sub、email を検証。さらに Pages セッション、リポジトリ管理権限、更新時の Origin とアカウント照合を利用する。GitHub への再ログインが起こり得るが、独自セッションを発行しない。Pages 用 App と配信用 installation を分離する。
- **B** [プラグインの説明](https://pagescms.org/docs/extending/plugins/)だけでは判断できない。3.11.0 `src/plugins/server.ts` の `auth.plugins` は Better Auth 拡張。専用の Sign-in Provider 登録・ボタン・GitHub 紐付けをまとめた契約ではない。Pocket ID OIDC を足すだけでは GitHub の管理権限は得られず、今回は不採用。
- **C** Access JWT を検証する部分は A でも必須。そこから Pages セッションを自動生成する案は、アカウント対応・失効・再認証まで自前になるため不採用。Access メールヘッダーだけでは認証しない。

## 公開境界

[標準 Actions](https://pagescms.org/docs/configuration/actions/) は `payload` 入力の workflow_dispatch と run 管理。従来の `attempt` は固定スナップショット、対象媒体一つ、結果コールバックの識別子。両方を並立させず、後者を継続する。予約時刻に最新版を一度だけ確定、即時は表示版と照合。記事・媒体単位で実行を直列化し、失敗した attempt だけ再実行する。未選択の publication は更新しない。

`shared/articles.ts` が本文・メタデータ・画像参照を変換。`delivery/publisher.ts` は Worker と Bun 共通の配送先検証・ファイル計画で、完全な独立投稿 CLI ではない。`chibicms-deliver.mjs` は Actions OIDC で GET する契約を維持し、Qiita CLI か選択ブランチへの単一ファイル反映後に結果を POST する。API を廃止すると原稿の受渡しと Qiita ID の永続化が別途必要になる。公開画像はまず非公開 work/、成功通知後に public/ に移す。通知不達時は外部に投稿済みでも running で画像がまだ見えないことがある。二重投稿防止のため実行ログと外部 ID を照合し、無条件に再実行しない。サイトと Zenn の成功はブランチ反映まで。