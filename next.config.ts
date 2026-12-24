import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: "/restablecer-contrasena",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
