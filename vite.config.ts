import { defineConfig } from "vite-plus";
import { voidPlugin } from "void";
import { voidVue } from "@void/vue/plugin";

export default defineConfig({
  cacheDir: process.env.CHIBI_E2E === "1" ? "node_modules/.vite-e2e" : "node_modules/.vite",
  plugins: [
    voidPlugin({
      persistTo:
        process.env.CHIBI_E2E === "1" ? process.env.CHIBI_E2E_STATE || ".void/e2e" : ".void/local",
    }),
    voidVue(),
  ],
  optimizeDeps: {
    include: [
      "codemirror",
      "@replit/codemirror-vim",
      "@codemirror/lang-markdown",
      "@codemirror/state",
      "@codemirror/view",
      "dompurify",
    ],
    exclude: ["@ox-content/wasm"],
  },
  server: { host: "127.0.0.1", port: 5173, strictPort: true },
});
