import { registerHooks } from "node:module";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (err) {
      const parent = context.parentURL ?? "";
      if ((specifier.startsWith("./") || specifier.startsWith("../")) && parent.endsWith(".ts")) {
        for (const suffix of [".ts", "/index.ts"]) {
          const url = new URL(specifier + suffix, parent);
          if (existsSync(fileURLToPath(url))) return next(url.href, context);
        }
      }
      throw err;
    }
  },
});

await import("./server.ts");
