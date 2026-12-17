import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "StandDesk",
    short_name: "StandDesk",
    description: "A local Next.js dashboard for a StandDesk / Jiecang standing desk.",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#070d1a",
    theme_color: "#070d1a",
    lang: "en-GB",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
