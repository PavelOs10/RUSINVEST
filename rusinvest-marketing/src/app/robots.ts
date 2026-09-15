import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://rsnvs.ru";
  const production = process.env.NODE_ENV === "production" && site === "https://rsnvs.ru";
  return {
    rules: production
      ? [{ userAgent: "*", allow: "/", disallow: ["/api/", "/search?*"] }]
      : [{ userAgent: "*", disallow: "/" }],
    sitemap: production ? `${site}/sitemap.xml` : undefined,
    host: production ? site : undefined,
  };
}
