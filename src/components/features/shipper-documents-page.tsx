"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Card, Input, Button } from "@/components/ui";
import { DocumentListItem } from "@/components/features/document-upload";

type DocItem = {
  id: string;
  fileName: string;
  documentType: string;
  entityType: string;
  entityId: string;
  uploadedBy?: { fullName?: string } | null;
  trip?: {
    order?: {
      id: string;
      orderNumber: string;
      pickupCity: string;
      dropoffCity: string;
    } | null;
  } | null;
  order?: {
    id: string;
    orderNumber: string;
    pickupCity: string;
    dropoffCity: string;
  } | null;
};

type OrderGroup = {
  orderId: string;
  orderNumber: string;
  route: string;
  documents: DocItem[];
};

export function ShipperDocumentsPage({ documents }: { documents: DocItem[] }) {
  const [search, setSearch] = useState("");

  const groups = useMemo(() => {
    const map = new Map<string, OrderGroup>();

    for (const doc of documents) {
      const order = doc.order || doc.trip?.order;
      const orderId = order?.id || doc.entityId;
      const orderNumber = order?.orderNumber || (doc.entityType === "order" ? doc.entityId.slice(0, 8) : "Без заявки");
      const route = order ? `${order.pickupCity} → ${order.dropoffCity}` : "—";

      if (!map.has(orderId)) {
        map.set(orderId, { orderId, orderNumber, route, documents: [] });
      }
      map.get(orderId)!.documents.push(doc);
    }

    return [...map.values()].sort((a, b) => b.orderNumber.localeCompare(a.orderNumber));
  }, [documents]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) =>
      [g.orderNumber, g.route, ...g.documents.flatMap((d) => [d.fileName, d.documentType, d.uploadedBy?.fullName])]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [groups, search]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Документы</h1>
      <Card>
        <div className="mb-4 flex gap-3">
          <Input
            placeholder="Поиск по № заявки, маршруту, файлу..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />
          <Button variant="secondary" onClick={() => setSearch("")}>Сбросить</Button>
        </div>
        <div className="space-y-4">
          {filtered.map((group) => (
            <div key={group.orderId} className="rounded-xl border border-border overflow-hidden">
              <div className="flex items-center justify-between gap-3 bg-surface-hover/60 px-4 py-3">
                <div>
                  {group.orderId.length === 36 ? (
                    <Link href={`/shipper/orders/${group.orderId}`} className="font-semibold text-brand hover:underline">
                      {group.orderNumber}
                    </Link>
                  ) : (
                    <span className="font-semibold">{group.orderNumber}</span>
                  )}
                  <p className="text-xs text-muted-foreground mt-0.5">{group.route}</p>
                </div>
                <span className="text-xs text-muted-foreground">{group.documents.length} док.</span>
              </div>
              <div className="divide-y divide-border/50">
                {group.documents.map((d) => (
                  <DocumentListItem key={d.id} doc={d as never} />
                ))}
              </div>
            </div>
          ))}
          {!filtered.length && <p className="text-muted-foreground text-sm py-4">Документов не найдено</p>}
        </div>
      </Card>
    </div>
  );
}
