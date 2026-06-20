import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@persona-agent/contracts", "@persona-agent/ui"]
};

export default nextConfig;
