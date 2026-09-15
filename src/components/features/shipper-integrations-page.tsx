"use client";

import Link from "next/link";
import { KeyRound } from "lucide-react";
import { Card } from "@/components/ui";
import { SHIPPER_IMPLEMENTED_CONNECTORS } from "@/lib/integrations-catalog";

export function ShipperIntegrationsPage() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">API и интеграции</h1>
        <p className="text-sm text-muted-foreground">
          Показаны только реализованные подключения. 1С появится отдельным контуром — здесь его нет.
        </p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        {SHIPPER_IMPLEMENTED_CONNECTORS.map((item) => (
          <Card key={item.provider} className="p-5">
            <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{item.type}</p>
            <h2 className="mt-1 text-lg font-semibold">{item.name}</h2>
            <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.description}</p>
            <Link href={item.targetHref} className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-brand hover:underline">
              <KeyRound size={14} />
              {item.targetLabel}
            </Link>
          </Card>
        ))}
      </div>
    </div>
  );
}
