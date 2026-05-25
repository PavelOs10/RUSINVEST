"use client";

import { Moon, Sun } from "lucide-react";
import { useTheme } from "./theme-provider";
import { cn } from "@/lib/utils";

export function ThemeToggle({ className = "", lightBg = false }: { className?: string; lightBg?: boolean }) {
  const { theme, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      className={cn(
        "inline-flex items-center justify-center rounded-xl p-2.5 transition-all",
        lightBg ? "hover:bg-surface-hover text-muted-foreground" : "hover:bg-white/10 text-nav-muted",
        className
      )}
      title={theme === "light" ? "Тёмная тема" : "Светлая тема"}
      aria-label="Переключить тему"
    >
      {theme === "light" ? <Moon size={18} /> : <Sun size={18} />}
    </button>
  );
}
