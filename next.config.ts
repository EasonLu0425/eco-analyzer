import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dashboard is opened through this machine's LAN IP. Without this entry Next.js
  // blocks the dev resources for that host, the page never hydrates and nothing is clickable.
  allowedDevOrigins: ["192.168.20.131"],
};

export default nextConfig;
