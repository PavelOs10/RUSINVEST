"use client";

import { evaluatePassword, getPasswordPolicy } from "@/lib/password-policy";
import { cn } from "@/lib/utils";

export function PasswordStrength({ value }: { value: string }) {
  const policy = getPasswordPolicy();
  const check = evaluatePassword(value, policy);
  const bars = 4;
  const colors = ["bg-red-500", "bg-orange-500", "bg-amber-500", "bg-emerald-500"];

  return (
    <div className="space-y-1.5">
      <div className="flex gap-1">
        {Array.from({ length: bars }).map((_, i) => (
          <span
            key={i}
            className={cn(
              "h-1 flex-1 rounded-full bg-border",
              value && i < check.score && colors[Math.max(0, check.score - 1)]
            )}
          />
        ))}
      </div>
      <p className="text-[11px] leading-snug text-muted-foreground">
        {value && check.label ? `${check.label}. ` : ""}
        Требования: не менее {policy.minLength} символов
        {policy.requireLetter ? ", буква" : ""}
        {policy.requireDigit ? ", цифра" : ""}.
        {check.hints.length ? ` Сейчас не хватает: ${check.hints.join(", ")}.` : ""}
      </p>
    </div>
  );
}
