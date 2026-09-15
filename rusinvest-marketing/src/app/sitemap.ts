import type { MetadataRoute } from "next";

export default function sitemap(): MetadataRoute.Sitemap {
  const site = process.env.NEXT_PUBLIC_SITE_URL || "https://rsnvs.ru";
  const lastModified = new Date("2026-09-15T00:00:00+04:00");
  return [
    { url: site, lastModified, changeFrequency: "daily", priority: 1 },
    { url: `${site}/zakazchikam`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${site}/perevozchikam`, lastModified, changeFrequency: "weekly", priority: 0.8 },
    { url: `${site}/konteynernye-avtoperevozki`, lastModified, changeFrequency: "weekly", priority: 0.7 },
    { url: `${site}/privacy`, lastModified, changeFrequency: "monthly", priority: 0.3 },
    { url: `${site}/terms`, lastModified, changeFrequency: "monthly", priority: 0.3 },
    { url: `${site}/tariffs`, lastModified, changeFrequency: "monthly", priority: 0.5 },
    { url: `${site}/requisites`, lastModified, changeFrequency: "monthly", priority: 0.3 },
    { url: `${site}/contacts`, lastModified, changeFrequency: "monthly", priority: 0.5 },
  ];
}
