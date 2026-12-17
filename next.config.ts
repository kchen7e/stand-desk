import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  allowedDevOrigins: ["127.0.0.1"],
  devIndicators: false,
  // Native CoreBluetooth addon: keep it out of the bundle and resolve it at runtime.
  serverExternalPackages: ["@stoprocent/noble", "@stoprocent/bluetooth-hci-socket"],
};

export default nextConfig;
