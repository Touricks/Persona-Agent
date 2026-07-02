/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  transpilePackages: ["@persona-memory/contracts"],
  typedRoutes: true
};

export default nextConfig;
