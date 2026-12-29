# プラグイン保守

`cms/pagescms.config.ts` の `definePlugin` は ID `chibi`。共有するマネージャー権限とAPIのため一つの登録にまとめた。`.pages.yml` からコードはインストールされない。

- `plugins/pocket.server.ts` は Pages の auth 拡張。`plugins/migrations` を Pages 用 D1 に適用する。本人の GitHub 数値 ID と既存の確認済みユーザーを照合し、本人操作で Access の発行者・対象・sub のハッシュを紐付ける。未連携・不一致時は自動ログインしない。アカウント設定 → Pocket ID で連携・解除可能（既存セッションは別途ログアウト）。Pages から明示的にログアウトしたブラウザーでは自動再ログインを抑止する。Access のログアウトは別操作。
- `plugins/client.ts` → `dashboardTop` はショートカット、`appRoot` と Worker はプロジェクト入口を drafts に誘導。`repositoryPageTop` で articles の drafts Overview に管理 UI を表示。`entryActions` は編集画面のプレビューと公開ダイアログに使用する。`dashboard.tsx` の日付処理は `tokyo.ts`。終日は日付文字列、時間指定は JST に変換し終了境界を含めない。`routes/api/calendar.ts` は `singleEvents=true`、ページング、id/summary/start/end のみ。カレンダーとインスタンス ID のハッシュで既存 slug を再利用。初回は revision 空で作成し、同時保存は Git の expectedHeadOid で拒否。会議の HTTP(S) リンクを題名から除く。予定名そのものに個人情報がないかは公開前に確認する。
- `plugins/server.ts` の `state/calendar/image/change` は `/api/plugins/chibi/` 配下、`owner=uvu1&repo=articles&branch=drafts` が必要。manager でのみ利用可。`change` は POST JSON、同一 Origin と `x-pagescms-account` が必要。`save` はイベント新規作成のみ。`state` は初回に公開情報を取り込むため、検証中は必ず使い捨て DB を使う。
- `preview.tsx` は編集中の本文をサイト用に変換後、 Ox Content + DOMPurify で描画。外部サービスの埋め込みや CSS の完全再現ではない。`entry.tsx` は `.pages.yml` の `site` と `preview` が渡すタイトル・本文を標準の分割パネルに描画する。未保存のプレビューと公開用の保存版は別。公開時は未保存のフォーム差分ではなく、編集画面と GitHub のファイル SHA を照合し、即時公開はその版、予約公開は実行時点の最新保存版を使う。分析は UTC、欠測は —、ランキングは取得分のみ。
- `worker.ts` が全体の Access、外部経路、Cron を担当。`vite.config.ts` は公式 `pagescms/vite` を使い、共有コードの `void`、`void/db`、`void/storage`、`void/schema-d1` のみ Hono・Drizzle・R2 へ差し替える。型の対応は `tsconfig.json` と揃える。新しい Void API を使う場合は互換層を先に確認する。`import.meta.env.DEV` のローカルサンプルは本番ビルドに持ち込まない。
- [Field API](https://pagescms.org/docs/extending/field-api/) は shared の定義と client の editor/view を登録する契約。文書全体の YAML 再出力を変更する API ではないため使わず、事前変換と標準フィールドで新旧記事を統一する。`tools/articles.ts` はローカル専用で、3.11.0 の `entry-editor.ts` の通常フォーム（非ローカライズ、merge 有効）の変換順に従う。

## 更新手順

1. [リリース](https://github.com/pages-cms/pages-cms/releases) と公式 Cloudflare テンプレートの依存・互換日を確認。`cms/` で `npm install -E pagescms@<版>`、React、Vite、Wrangler、Miniflare も対応版を選び lock をレビュー。
2. `src/plugins/{server,client}.ts`、`src/server/routes/{entries,plugin-request}.ts`、`src/server/content/entry-editor.ts`、`src/shared/content-serialization.ts` と `pagescms/server-entry` の契約、スロット、URL、認証例外、`discover` と `authorize` の両方を再確認。公開 API 以外を参照する互換性テストも追従する。
3. [開発・テスト](deployment.md)を実施。ビルドだけでなく workerd で起動する。D1 コピーに移行を試し、未認証・他人・管理者、Webhook、一括変換とフォーム再保存の差分、画像、予約・再試行を確認。問題があればバージョンを戻す。Pages の D1 変更は Worker の巻き戻しだけでは戻らない。