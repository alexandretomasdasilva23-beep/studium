import type { MetadataRoute } from "next";
/** Instalável (PWA básica). Não há service worker: não existe modo offline — não prometemos o que não fazemos. */
export default function manifest(): MetadataRoute.Manifest {
  return { name: process.env.APP_NAME || "Studium", short_name: process.env.APP_NAME || "Studium", start_url: "/app", display: "standalone", background_color: "#ffffff", theme_color: "#2f5bea", icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }] };
}
