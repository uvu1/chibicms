import { defineConfig, definePlugin } from "pagescms";

export default defineConfig({
  target: "cloudflare",
  plugins: [
    definePlugin({
      id: "chibi",
      server: new URL("./plugins/server.ts", import.meta.url),
      client: new URL("./plugins/client.ts", import.meta.url),
    }),
  ],
});
