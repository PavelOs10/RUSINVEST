"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Plug } from "lucide-react";

type Item = {
  provider: string;
  name: string;
  status: string;
  targetHref: string;
  targetLabel: string;
};

export function ConnectedIntegrationsBanner({
  providers,
  className,
}: {
  providers?: string[];
  className?: string;
}) {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    const wanted = providers ? providers.join(",") : "";
    fetch("/api/company/integrations")
      .then((r) => r.json())
      .then((d) => {
        const list: Item[] = (d.items || []).filter((i: Item) => i.status === "connected");
        setItems(wanted ? list.filter((i) => wanted.split(",").includes(i.provider)) : list);
      })
      .catch(() => setItems([]));
  }, [providers]);

  if (!items.length) {
    if (!providers?.length) return null;
    return (
      <p className={className || "text-xs text-muted-foreground"}>
        Внешние сервисы не подключены.{" "}
        <Link href="/carrier/settings/integrations" className="text-brand hover:underline">
          Открыть интеграции
        </Link>
      </p>
    );
  }

  return (
    <div className={className || "flex flex-wrap items-center gap-2"}>
      {items.map((item) => (
        <Link
          key={item.provider}
          href={item.targetHref}
          className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/15 dark:text-emerald-300"
        >
          <Plug size={12} />
          {item.name} · данные в {item.targetLabel.toLowerCase()}
        </Link>
      ))}
    </div>
  );
}
