/** @type {import('next').NextConfig} */
// `output: "standalone"` is required by the Docker image, but the file-tracing
// step cannot run in the isolated local-runtime copy (node_modules there is a
// junction). Set NEXT_STANDALONE=false for `next start` deployments.
const standalone = process.env.NEXT_STANDALONE !== "false";

const nextConfig = {
  reactStrictMode: true,
  compress: true,
  poweredByHeader: false,
  // Optional staged build output (used by deploy.ps1 to avoid deleting the
  // live .next directory while a production build is running).
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  ...(standalone ? { output: "standalone" } : {}),
  images: {
    domains: [],
  },
  async redirects() {
    const retired = [
      "/positions", "/portfolio", "/live", "/risk", "/executions", "/journal",
      "/signals", "/strategy-instances", "/market", "/watchlist", "/alerts",
      "/reports", "/monitoring",
    ];
    return retired.map((source) => ({
      source,
      destination: "/dashboard",
      permanent: false,
    }));
  },
  experimental: {
    optimizePackageImports: [
      "lucide-react",
      "@radix-ui/react-icons",
    ],
  },
};

const withBundleAnalyzer = (() => {
  try {
    return require("@next/bundle-analyzer")({
      enabled: process.env.ANALYZE === "true",
    });
  } catch {
    return (config) => config;
  }
})();

module.exports = withBundleAnalyzer(nextConfig);
