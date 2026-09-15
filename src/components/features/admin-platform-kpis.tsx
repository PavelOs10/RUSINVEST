"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { StatCard } from "@/components/ui";

type Item = { id: string; label: string; value: number; href: string };

export function AdminPlatformKpis() {
  const [items, setItems] = useState<Item[]>([]);

  useEffect(() => {
    fetch("/api/admin/platform-kpis")
      .then((r) => r.json())
      .then((d) => setItems(d.items || []))
      .catch(() => undefined);
  }, []);

  if (!items.length) return null;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {items.map((item) => (
        <Link key={item.id} href={item.href} className="block">
          <StatCard title={item.label} value={item.value} />
        </Link>
      ))}
    </div>
  );
}
