import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  async headers() {
    return [{
      source: "/restablecer-contrasena",
      headers: [{ key: "Referrer-Policy", value: "no-referrer" }],
    }, {
      // Portales y enlaces personales: pueden mostrar datos de menores.
      source: "/:section(admin|padres|coach|onboarding|acceso-familias|confirmar|invitacion|invitacion-coach|pagar|estadistico)/:path*",
      headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }],
    }];
  },
  experimental: {
    serverActions: { bodySizeLimit: "4.5mb" },
  },
};

export default nextConfig;
