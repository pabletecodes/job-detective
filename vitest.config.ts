import { fileURLToPath } from "node:url";
import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  // The UI's `.tsx` files use React's automatic JSX runtime, as Next.js does.
  esbuild: { jsx: "automatic" },
  resolve: {
    // The UI imports its own files as `@/…`, as set in ui/tsconfig.json.
    alias: { "@/": fileURLToPath(new URL("./ui/", import.meta.url)) },
  },
  test: {
    exclude: [...configDefaults.exclude, ".claude/**", "ui/.next/**"],
  },
});
