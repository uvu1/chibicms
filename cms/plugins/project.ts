export const overview = "/github/uvu1/articles/drafts";
export const collection = `${overview}/collection/articles`;
export const overviewId = "/github/$owner/$repo/$branch/";

// Only project landing pages. Never rewrite a file, editor, or API request.
export function projectLanding(path: string) {
  return /^\/github\/uvu1\/articles(?:\/(?:main|zenn-published))?\/?$/i.test(path);
}
