import { overview, collection } from "./project";
export default function Shortcut() {
  return (
    <nav aria-label="執筆" className="flex flex-wrap gap-4 rounded-lg border p-4">
      <a className="font-bold" href={overview}>
        articles · 概要とカレンダー
      </a>
      <a href={collection}>下書き一覧</a>
      <a href={`${collection}/new`}>新規記事</a>
    </nav>
  );
}
