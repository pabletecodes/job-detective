import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The engine in `src/` imports its TypeScript files as `./name.js`, as Node.js needs. Webpack maps them back to
  // `.ts`; Turbopack can't yet, so `npm run ui` and `ui:dev` build with webpack.
  webpack: (config) => {
    config.resolve.extensionAlias = { ".js": [".ts", ".tsx", ".js"] };
    return config;
  },
};

export default nextConfig;
