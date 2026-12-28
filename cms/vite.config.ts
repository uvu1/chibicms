import { pagescms } from "pagescms/vite";
import { fileURLToPath } from "node:url";

// Keep the old build intact; only this target substitutes Void's runtime imports.
const adapter = fileURLToPath(new URL("./runtime.server.ts", import.meta.url));
export default {
  plugins: await pagescms(),
  resolve: {
    alias: [
      { find: /^void\/schema-d1$/, replacement: "drizzle-orm/sqlite-core" },
      { find: /^void(?:\/(?:db|storage))?$/, replacement: adapter },
    ],
  },
};
