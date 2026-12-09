import path from "node:path";
import type { NextConfig } from "next";

// Pin the workspace root (ltx-local-studio) so a stray lockfile in a parent folder cannot move it.
const root = path.join(__dirname, "..", "..");

const nextConfig: NextConfig = {
  transpilePackages: [
    "@ltx-studio/shared-types",
    "@ltx-studio/generation-core",
  ],
  // ws is a Node.js native package — don't bundle it for the server bundle.
  serverExternalPackages: ["ws"],
  outputFileTracingRoot: root,
  turbopack: { root },
};

export default nextConfig;
