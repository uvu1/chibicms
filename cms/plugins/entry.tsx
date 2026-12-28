import { overview } from "./project";
export default function Entry({
  file,
  owner,
  repo,
  branch,
}: {
  file: string;
  owner: string;
  repo: string;
  branch: string;
}) {
  const slug = /^(?:articles\/)?([a-z0-9_-]{12,50})\.md$/.exec(file)?.[1];
  if (!slug || owner !== "uvu1" || repo !== "articles" || branch !== "drafts") return null;
  return <a href={`${overview}?chibi=${slug}`}>保存版のプレビュー・公開・分析</a>;
}
