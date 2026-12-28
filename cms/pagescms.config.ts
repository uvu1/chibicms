import { defineConfig, definePlugin } from "pagescms";

export default defineConfig({
  target: "cloudflare",
  plugins: [
    definePlugin({
      id: "chibi",
      migrations: new URL("./plugins/migrations", import.meta.url),
      server: new URL("./plugins/server.ts", import.meta.url),
      client: new URL("./plugins/client.ts", import.meta.url),
    }),
  ],
});
