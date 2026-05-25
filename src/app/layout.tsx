import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "@/components/theme/theme-provider";
import { ThemeScript } from "@/components/theme/theme-script";
import { BackgroundWatermark } from "@/components/ui/background-watermark";
import "./themes.css";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin", "cyrillic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "РУСИНВЕСТ Онлайн — Платформа управления логистикой",
  description: "Платформа управления логистикой и рейсами — умный хаб для планирования, контроля и оптимизации перевозок",
  icons: { icon: "/logos/logo-mark.png" },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="ru"
      className={`light ${geistSans.variable} ${geistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full bg-background text-foreground">
        <ThemeScript />
        <ThemeProvider>
          <BackgroundWatermark />
          <div className="relative z-[1] min-h-full">{children}</div>
        </ThemeProvider>
      </body>
    </html>
  );
}
