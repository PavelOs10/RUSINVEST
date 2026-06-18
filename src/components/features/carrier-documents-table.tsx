"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Input, Button } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { formatOrderRoute } from "@/lib/order-options";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";
import { Eye } from "lucide-react";

const TABLE_ID = "carrier-documents";

export type CarrierDocumentTripRow = {
  id: string;
  order: {
    orderNumber: string;
    orderDirection?: string | null;
    pickupCity: string;
    dropoffCity: string;
    portCode?: string | null;
    customsRegime?: string | null;
    customsAddress?: string | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: { truckNumber: string; displayName?: string | null } | null;
  documents: Array<{ id: string; documentType: string; fileName: string; verificationStatus?: string | null; mimeType?: string | null }>;
};

function DocActions({ doc }: { doc: { id: string; fileName: string; mimeType?: string | null } }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const isPdf = doc.mimeType?.includes("pdf") || doc.fileName.toLowerCase().endsWith(".pdf");

  if (!doc.id) return <span className="text-muted-foreground">—</span>;

  return (
    <>
      <div className="flex items-center gap-2">
        <button
          type="button"
          className="p-1 rounded text-brand hover:bg-brand/10"
          title="Просмотр"
          onClick={() => setPreviewOpen(true)}
        >
          <Eye size={14} />
        </button>
        <a
          href={`/api/documents/${doc.id}?download=1`}
          download={doc.fileName}
          className="text-brand hover:underline text-xs whitespace-nowrap"
        >
          Скачать
        </a>
      </div>
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => setPreviewOpen(false)}>
          <div
            className="relative w-full max-w-4xl max-h-[90vh] rounded-2xl border border-border bg-surface shadow-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <p className="font-semibold truncate">{doc.fileName}</p>
              <button type="button" onClick={() => setPreviewOpen(false)} className="text-sm text-muted-foreground hover:text-foreground">
                Закрыть
              </button>
            </div>
            <div className="flex-1 min-h-[400px] bg-muted/30">
              {isPdf ? (
                <iframe src={`/api/documents/${doc.id}?inline=1`} className="w-full h-[70vh]" title={doc.fileName} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/documents/${doc.id}?inline=1`} alt={doc.fileName} className="max-h-[70vh] w-full object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function CarrierDocumentsTable({ trips }: { trips: CarrierDocumentTripRow[] }) {
  const [search, setSearch] = useState("");
  const cols = useResizableColumns(TABLE_ID, {
    orderNumber: 10,
    driver: 12,
    vehicle: 10,
    route: 18,
    ttn: 14,
    emptyTtn: 14,
    status: 10,
    actions: 12,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);
  const w = cols.widths;
  const th = "pb-3 pr-3 font-medium text-muted-foreground";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter((trip) => {
      const ttn = trip.documents.find((d) => d.documentType === "transport_note");
      const emptyTtn = trip.documents.find((d) => d.documentType === "eir");
      return [
        trip.order.orderNumber,
        formatOrderRoute(trip.order),
        trip.assignedDriver?.fullName,
        trip.assignedVehicle?.displayName,
        trip.assignedVehicle?.truckNumber,
        ttn?.fileName,
        emptyTtn?.fileName,
        ttn?.verificationStatus,
        VERIFICATION_STATUS_LABELS[ttn?.verificationStatus || "missing"],
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [trips, search]);

  if (!trips.length) {
    return <p className="text-muted-foreground py-8 text-center">Нет выполненных заявок</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          placeholder="Поиск по № заявки, маршруту, водителю, ТС, файлу, статусу..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        <Button variant="secondary" onClick={() => setSearch("")}>Сбросить</Button>
      </div>
      <div className="overflow-x-auto">
        <table
          data-table-id={TABLE_ID}
          className="w-full table-fixed min-w-[1000px]"
          style={{ fontSize: `${fontSizePx}px` }}
        >
          <colgroup>
            {Object.entries(w).map(([k, pct]) => (
              <col key={k} style={{ width: `${pct}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-border text-left">
              <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>№ заявки</ResizableTh>
              <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
              <ResizableTh colKey="vehicle" width={w.vehicle} onResizeStart={cols.startResize} className={th}>ТС</ResizableTh>
              <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
              <ResizableTh colKey="ttn" width={w.ttn} onResizeStart={cols.startResize} className={th}>ТТН</ResizableTh>
              <ResizableTh colKey="emptyTtn" width={w.emptyTtn} onResizeStart={cols.startResize} className={th}>Порожняя ТТН</ResizableTh>
              <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
              <ResizableTh colKey="actions" width={w.actions} onResizeStart={cols.startResize} className={th}>Действия</ResizableTh>
            </tr>
          </thead>
          <tbody>
            {filtered.map((trip) => {
              const ttn = trip.documents.find((d) => d.documentType === "transport_note");
              const emptyTtn = trip.documents.find((d) => d.documentType === "eir");
              const isImport = trip.order.orderDirection === "import_route";
              const primaryDoc = ttn || emptyTtn;

              return (
                <tr key={trip.id} className="border-b border-border/50 align-top">
                  <td className="py-3 pr-3 font-medium">
                    <Link href={`/carrier/trips/${trip.id}`} className="text-brand hover:underline">
                      {trip.order.orderNumber}
                    </Link>
                  </td>
                  <td className="py-3 pr-3">{trip.assignedDriver?.fullName || "—"}</td>
                  <td className="py-3 pr-3">{trip.assignedVehicle?.displayName || trip.assignedVehicle?.truckNumber || "—"}</td>
                  <td className="py-3 pr-3">{formatOrderRoute(trip.order)}</td>
                  <td className="py-3 pr-3">{ttn ? ttn.fileName : "—"}</td>
                  <td className="py-3 pr-3">{isImport ? (emptyTtn ? emptyTtn.fileName : "—") : "—"}</td>
                  <td className="py-3">
                    <Badge
                      status={ttn?.verificationStatus || "missing"}
                      label={VERIFICATION_STATUS_LABELS[ttn?.verificationStatus || "missing"]}
                    />
                  </td>
                  <td className="py-3 pr-3">
                    {primaryDoc ? <DocActions doc={primaryDoc} /> : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {!filtered.length && <p className="text-muted-foreground py-8 text-center">Документов не найдено</p>}
      </div>
    </div>
  );
}
