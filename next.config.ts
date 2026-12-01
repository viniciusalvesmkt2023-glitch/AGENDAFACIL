import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Arquivos e áudios enviados pelo chat do admin (até 3,5 MB). A Vercel limita o corpo a 4,5 MB.
    serverActions: { bodySizeLimit: "4mb" },
  },
};

export default nextConfig;
