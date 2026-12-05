import { defineConfig } from "void/config";
export default defineConfig({
  head: {
    htmlAttrs: { lang: "ja" },
    link: [{ rel: "icon", href: "/favicon.svg", type: "image/svg+xml" }],
  },
  cloudflare: {
    name: "chibicms",
    preview_urls: true,
    workers_dev: true,
    ...(process.env.CHIBI_BEFORE_CUTOVER === "1"
      ? { routes: [] }
      : { routes: [{ pattern: "cms.uvu1.me", custom_domain: true }] }),
  },
});
