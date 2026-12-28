import type { MetadataRoute } from "next";
import { t } from "@/lib/i18n";

// What a phone needs to put the application on its home screen (SRS 24: "PWA
// recommended"). The start address is "/", which sends each person to the home of their
// role, or to the login page.
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: t("app.name"),
    short_name: t("pwa.shortName"),
    description: t("app.description"),
    lang: "hr",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "any",
    background_color: "#f8fafc",
    theme_color: "#0f766e",
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
