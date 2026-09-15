import { Suspense, type ReactNode } from "react";
import type { Metadata } from "next";
import { BRAND_NAME, BRAND_POSITIONING } from "@/lib/public-auth";

export const metadata: Metadata = {
  title: `${BRAND_NAME} — вход и регистрация`,
  description: BRAND_POSITIONING,
};

/** Браузер начинает качать фото порта до гидрации клиентской страницы. */
export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <link
        rel="preload"
        as="image"
        href="/media/landing-port.webp"
        type="image/webp"
        fetchPriority="high"
      />
      <Suspense fallback={null}>{children}</Suspense>
    </>
  );
}
