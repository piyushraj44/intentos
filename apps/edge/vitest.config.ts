import { cloudflareTest } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    cloudflareTest({
      wrangler: { configPath: "./wrangler.jsonc" },
      remoteBindings: false,
      miniflare: { bindings: { AI_MODE: "fixture", OPERATOR_CODE: "test-operator-code-0123456789" } },
    }),
  ],
  test: { include: ["test/**/*.test.ts"] },
});
