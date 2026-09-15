import type { Metadata } from "next";
import { Geologica, Manrope } from "next/font/google";
import { Footer } from "@/components/footer";
import { Header } from "@/components/header";
import { CookieConsent } from "@/components/cookie-consent";
import { UtmCapture } from "@/components/utm-capture";
import { YandexMetrika } from "@/components/yandex-metrika";
import { COMPANY } from "@/components/legal-page";
import "./globals.css";

const display = Geologica({
  subsets: ["latin", "cyrillic"],
  variable: "--font-display",
  display: "swap",
});

const body = Manrope({
  subsets: ["latin", "cyrillic"],
  variable: "--font-body",
  display: "swap",
});

const POSITIONING =
  "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе.";

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://rsnvs.ru";

export const metadata: Metadata = {
  title: {
    default: "РУСИНВЕСТ — цифровой экспедитор контейнерной логистики",
    template: "%s | РУСИНВЕСТ",
  },
  description: POSITIONING,
  metadataBase: new URL(SITE_URL),
  alternates: { canonical: "/" },
  openGraph: {
    title: "РУСИНВЕСТ — цифровой экспедитор контейнерной логистики",
    description: POSITIONING,
    locale: "ru_RU",
    type: "website",
    images: ["/opengraph-image"],
  },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      "@id": `${SITE_URL}/#organization`,
      name: "РУСИНВЕСТ",
      legalName: COMPANY.name,
      url: SITE_URL,
      email: COMPANY.email,
      telephone: COMPANY.phone,
      taxID: COMPANY.inn,
      address: {
        "@type": "PostalAddress",
        streetAddress: "пер. Днепровского, 4, к. 9, оф. 2",
        addressLocality: "Новороссийск",
        postalCode: "353912",
        addressCountry: "RU",
      },
    },
    {
      "@type": "WebSite",
      "@id": `${SITE_URL}/#website`,
      url: SITE_URL,
      name: "РУСИНВЕСТ",
      description: POSITIONING,
      publisher: { "@id": `${SITE_URL}/#organization` },
      inLanguage: "ru-RU",
    },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="ru">
      <body className={`${display.variable} ${body.variable} antialiased`}>
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <UtmCapture />
        <YandexMetrika />
        <Header />
        <main>{children}</main>
        <Footer />
        <CookieConsent />
      </body>
    </html>
  );
}
