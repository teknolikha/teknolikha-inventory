import type { MetadataRoute } from "next";

// Lets phones and computers install the app (Add to Home Screen / Install app).
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Teknolikha Business Center",
    short_name: "Teknolikha",
    description: "Invoices, job orders, production board and stock for Teknolikha.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8f7ff",
    theme_color: "#6436e8",
    categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Invoices", url: "/invoices", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Production Board", url: "/production", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
      { name: "Job Orders", url: "/joborders", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] },
    ],
  };
}
