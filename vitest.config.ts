import { fileURLToPath, URL } from "node:url";

import { defineConfig } from "vitest/config";

export default defineConfig({
  esbuild: {
    jsx: "automatic",
    jsxImportSource: "react"
  },
  resolve: {
    alias: {
      "@persona-agent/contracts": fileURLToPath(new URL("./packages/contracts/src/index.ts", import.meta.url)),
      "@persona-agent/ai": fileURLToPath(new URL("./packages/ai/src/index.ts", import.meta.url)),
      "@persona-agent/db": fileURLToPath(new URL("./packages/db/src/index.ts", import.meta.url)),
      "@persona-agent/local-trace": fileURLToPath(new URL("./packages/local-trace/src/index.ts", import.meta.url)),
      "@persona-agent/local-workspace": fileURLToPath(
        new URL("./packages/local-workspace/src/index.ts", import.meta.url)
      ),
      "@persona-agent/persona-core": fileURLToPath(new URL("./packages/persona-core/src/index.ts", import.meta.url)),
      "@persona-agent/provider-surface": fileURLToPath(
        new URL("./packages/provider-surface/src/index.ts", import.meta.url)
      ),
      "@persona-agent/ui": fileURLToPath(new URL("./packages/ui/src/index.ts", import.meta.url))
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "tests/**/*.test.tsx", "packages/**/*.test.ts", "apps/**/*.test.ts"],
    server: {
      deps: {
        inline: [/^@mui\//, /^@emotion\//]
      }
    },
    coverage: {
      reporter: ["text", "html"]
    }
  }
});
