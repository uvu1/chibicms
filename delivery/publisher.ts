// Shared transport contract. The Worker owns revision selection, conversion and credentials.
// The Actions adapter can only publish one prepared file to one fixed destination.
export type Publication = {
  slug: string;
  target: "site" | "zenn" | "qiita";
  external: string;
  source: string;
};
export const validSlug = (s: string) => typeof s === "string" && /^[a-z0-9_-]{1,50}$/.test(s);
export const validZennSlug = (s: string) => validSlug(s) && s.length >= 12;

export function publicationPlan(input: Publication) {
  if (
    !validSlug(input.slug) ||
    (input.target === "zenn" && !validZennSlug(input.slug)) ||
    typeof input.source !== "string" ||
    !input.source ||
    typeof input.external !== "string"
  )
    throw Error("Invalid publication");
  if (input.target === "qiita") return { kind: "qiita" as const, file: `public/${input.slug}.md` };
  if (input.target !== "site" && input.target !== "zenn") throw Error("Invalid target");
  return {
    kind: "git" as const,
    branch: input.target === "site" ? "main" : "zenn-published",
    file: `articles/${input.slug}.md`,
  };
}
