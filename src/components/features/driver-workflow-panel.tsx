"use client";

import { TRIP_STATUS_LABELS, DRIVER_WORKFLOW_STEPS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { CheckCircle2, Circle } from "lucide-react";

export function DriverWorkflowPanel({
  currentStatus,
  returnContainerRequired = true,
}: {
  currentStatus: string;
  returnContainerRequired?: boolean;
}) {
  // 7.5 Если сдача порожних не нужна — шаг «Тара сдана» скрываем.
  const steps = returnContainerRequired
    ? DRIVER_WORKFLOW_STEPS
    : DRIVER_WORKFLOW_STEPS.filter((s) => s.status !== "returned");
  const currentIdx = steps.findIndex((s) => s.status === currentStatus);

  return (
    <div className="rounded-2xl border border-border bg-surface-elevated p-4 space-y-3">
      <h3 className="font-semibold text-sm">Этапы рейса (приложение водителя)</h3>
      <div className="space-y-2">
        {steps.map((step, idx) => {
          const done = currentIdx > idx;
          const active = step.status === currentStatus;
          return (
            <div
              key={step.status}
              className={cn(
                "flex gap-3 rounded-xl px-3 py-2 text-sm",
                active && "bg-brand/10 border border-brand/20",
                done && !active && "opacity-70"
              )}
            >
              {done ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
              ) : (
                <Circle size={18} className={cn("shrink-0 mt-0.5", active ? "text-brand" : "text-muted-foreground")} />
              )}
              <div>
                <p className={cn("font-medium", active && "text-brand")}>
                  {step.label}
                  {active && ` · ${TRIP_STATUS_LABELS[currentStatus] || currentStatus}`}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">{step.hint}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
