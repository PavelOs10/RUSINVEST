"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/lib/utils";

type LogoVariant = "full" | "mark" | "auto";

function LogoFrame({
  children,
  backdrop,
  className,
}: {
  children: ReactNode;
  backdrop?: boolean;
  className?: string;
}) {
  if (!backdrop) return <>{children}</>;

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-xl bg-white px-3 py-1.5 shadow-sm ring-1 ring-black/5",
        className
      )}
    >
      {children}
    </span>
  );
}

export function Logo({
  variant = "auto",
  className,
  width,
  height,
  backdrop,
}: {
  variant?: LogoVariant;
  className?: string;
  width: number;
  height: number;
  /** Белая подложка — для тёмного фона (шапка, тёмная тема) */
  backdrop?: boolean;
}) {
  const { theme } = useTheme();
  const useBackdrop = backdrop ?? theme === "dark";

  if (variant === "mark") {
    return (
      <LogoFrame backdrop={useBackdrop}>
        <Image
          src="/logos/logo-mark.png"
          alt="РУСИНВЕСТ"
          width={width}
          height={height}
          className={cn("shrink-0", className)}
          priority
        />
      </LogoFrame>
    );
  }

  return (
    <LogoFrame backdrop={useBackdrop}>
      <Image
        src="/logos/logo-dark.png"
        alt="РУСИНВЕСТ Онлайн"
        width={width}
        height={height}
        className={cn("shrink-0", className)}
        priority
      />
    </LogoFrame>
  );
}

export function NavLogo() {
  const { theme } = useTheme();

  return (
    <LogoFrame backdrop={theme === "dark"}>
      <Image
        src="/logos/logo-dark.png"
        alt="РУСИНВЕСТ Онлайн"
        width={168}
        height={44}
        className="h-9 w-auto shrink-0"
        priority
      />
    </LogoFrame>
  );
}
