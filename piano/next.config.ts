import os from "os";
import type { NextConfig } from "next";

function getLocalNetworkHosts(): string[] {
  const hosts: string[] = [];
  const interfaces = os.networkInterfaces();
  for (const entries of Object.values(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (!entry.internal && entry.family === "IPv4") {
        hosts.push(entry.address);
      }
    }
  }
  return hosts;
}

const envAllowedDevOrigins = process.env.ALLOWED_DEV_ORIGINS
  ? process.env.ALLOWED_DEV_ORIGINS.split(",").map((origin) => origin.trim()).filter(Boolean)
  : [];

const allowedDevOrigins = Array.from(
  new Set([...envAllowedDevOrigins, ...getLocalNetworkHosts(), "*.local"])
);

const nextConfig: NextConfig = {
  output: "export",
  basePath: "/piano",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  allowedDevOrigins,
};

export default nextConfig;
