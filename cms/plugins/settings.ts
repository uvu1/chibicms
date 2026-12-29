export function businessEnv(env: Record<string, string>): Record<string, string> {
  return {
    ...env,
    ARTICLES_REPO: "uvu1/articles",
    DRAFT_BRANCH: "drafts",
    GITHUB_APP_ID: env.CHIBI_APP_ID,
    GITHUB_APP_PKCS8: env.CHIBI_APP_PKCS8,
    GITHUB_INSTALLATION_ID: env.CHIBI_INSTALLATION_ID,
  };
}
