import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  serverExternalPackages: ["dockerode"],
  turbopack: {
    root: "/opt/ai-teams",
  },
};

export default nextConfig;
