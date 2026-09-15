"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button, Card, Input, Select } from "@/components/ui";
import { DocumentListItem } from "@/components/features/document-upload";

type Row = {
  tripId: string;
  orderId: string;
  orderNumber: string;
  route: string;
  container: string;
  kitStatus: string;
  kitLabel: string;
  complete: boolean;
  requiredDone: number;
  requiredTotal: number;
  documents: Array<{
    id: string;
    fileName: string;
    documentType: string;
    verificationStatus: string;
    uploadedAt?: string | Date | null;
    originalStatus?: string | null;
    mimeType?: string | null;
  }>;
};

export function ShipperTripDocumentsPage({
  rows,
  focusedTripId,
  from = "",
  to = "",
}: {
  rows: Row[];
  focusedTripId: string | null;
  from?: string;
  to?: string;
}) {
  const [search, setSearch] = useState("");
  const [kit, setKit] = useState(focusedTripId ? "all" : "all");
  const [periodFrom, setPeriodFrom] = useState(from);
  const [periodTo, setPeriodTo] = useState(to);
  const router = useRouter();
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (kit === "complete" && !r.complete) return false;
      if (kit === "incomplete" && r.complete) return false;
      if (!q) return true;
      return [r.orderNumber, r.route, r.container].some((v) => v.toLowerCase().includes(q));
    });
  }, [rows, search, kit]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Документы по рейсам</h1>
        <p className="text-sm text-muted-foreground">
          Комплект по каждому рейсу. Заказчику видны только подтверждённые версии.
        </p>
      </div>
      <div className="grid gap-3 sm:grid-cols-[1fr_160px_160px_auto_220px]">
        <Input placeholder="Рейс, контейнер, маршрут" value={search} onChange={(e) => setSearch(e.target.value)} />
        <Input type="date" aria-label="Период с" value={periodFrom} onChange={(e) => setPeriodFrom(e.target.value)} />
        <Input type="date" aria-label="Период по" value={periodTo} onChange={(e) => setPeriodTo(e.target.value)} />
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            const params = new URLSearchParams();
            if (periodFrom) params.set("from", periodFrom);
            if (periodTo) params.set("to", periodTo);
            if (focusedTripId) params.set("tripId", focusedTripId);
            router.push(`/shipper/documents${params.toString() ? `?${params}` : ""}`);
          }}
        >
          Период
        </Button>
        <Select
          options={[
            { value: "all", label: "Все комплекты" },
            { value: "complete", label: "Подтверждённые" },
            { value: "incomplete", label: "Неполные" },
          ]}
          value={kit}
          onChange={(e) => setKit(e.target.value)}
        />
      </div>
      {filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground">Подтверждённых комплектов пока нет</p>
      ) : (
        <div className="space-y-4">
          {filtered.map((row) => (
            <Card key={row.tripId}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <Link href={`/shipper/orders/${row.orderId}`} className="font-semibold text-brand hover:underline">
                    {row.orderNumber}
                  </Link>
                  <p className="text-sm text-muted-foreground">{row.route}</p>
                  {row.container && <p className="text-xs text-muted-foreground">Контейнер: {row.container}</p>}
                </div>
                <p className={`text-sm ${row.complete ? "text-emerald-600" : "text-muted-foreground"}`}>
                  {row.kitLabel}
                  {row.requiredTotal ? ` · ${row.requiredDone}/${row.requiredTotal}` : ""}
                </p>
              </div>
              <div className="mt-3 space-y-2">
                {row.documents.map((doc) => (
                  <div key={doc.id}>
                    <DocumentListItem
                      doc={{
                        ...doc,
                        uploadedAt: doc.uploadedAt || undefined,
                        mimeType: doc.mimeType || undefined,
                      }}
                      hideVerification
                    />
                    {doc.originalStatus && (
                      <p className="px-4 text-xs text-muted-foreground">
                        Оригинал:{" "}
                        {doc.originalStatus === "original_received"
                          ? "получен"
                          : doc.originalStatus === "original_sent"
                            ? "отправлен"
                            : "скан"}
                      </p>
                    )}
                  </div>
                ))}
                {row.documents.length === 0 && (
                  <p className="text-sm text-muted-foreground">Подтверждённых документов по этому рейсу ещё нет</p>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
