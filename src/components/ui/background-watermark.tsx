"use client";

import { useTheme } from "@/components/theme/theme-provider";
import { cn } from "@/lib/utils";

export function BackgroundWatermark() {
  const { theme } = useTheme();

  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
      <div
        className={cn(
          "absolute left-1/2 top-1/2 h-[min(75vw,560px)] w-[min(90vw,720px)] -translate-x-1/2 -translate-y-1/2 bg-contain bg-center bg-no-repeat",
          theme === "light"
            ? "opacity-[0.06]"
            : "opacity-[0.07] brightness-0 invert"
        )}
        style={{ backgroundImage: "url('/logos/logo-watermark.png')" }}
      />
      <div
        className={cn(
          "absolute inset-0",
          theme === "light"
            ? "bg-[radial-gradient(ellipse_at_top,rgba(160,33,33,0.04),transparent_55%)]"
            : "bg-[radial-gradient(ellipse_at_top,rgba(220,68,68,0.06),transparent_50%)]"
        )}
      />
    </div>
  );
}
