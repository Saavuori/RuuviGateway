import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// Where `npm run dev` finds a running gateway, see README.md
const gateway = process.env.GATEWAY_URL ?? "http://localhost:8080";

export default function config(phase: string): NextConfig {
  if (phase === PHASE_DEVELOPMENT_SERVER) {
    return {
      agentRules: false,
      rewrites: async () => [{ source: "/api/:path*", destination: `${gateway}/api/:path*` }],
    };
  }
  return { output: "export", assetPrefix: "./" };
}
