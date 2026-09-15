"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, Input, Button } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { formatOrderRoute } from "@/lib/order-options";
import { requiredDocsForOrder } from "@/lib/document-access";
import { completenessLabel, missingDocumentStatus, rejectedDocumentHint } from "@/lib/document-status";
import { GenerateInvoiceButton } from "@/components/features/generate-invoice-button";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";
import { Eye, Download, FileSpreadsheet } from "lucide-react";

const TABLE_ID = "carrier-documents";

function aggregateDocStatus(docs: Array<{ verificationStatus?: string | null }>, missingRequired: boolean) {
  if (!docs.length || missingRequired) return missingDocumentStatus("carrier").status;
  const statuses = docs.map((d) => d.verificationStatus || "uploaded");
  if (statuses.some((s) => s === "rejected")) return "rejected";
  if (statuses.every((s) => s === "approved")) return "approved";
  if (statuses.some((s) => s === "under_review" || s === "uploaded")) return "under_review";
  return statuses[0];
}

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
    containerNumbers?: string[] | null;
    requiredDocumentTypes?: string[] | null;
    orderSource?: string | null;
    linkedPlatformOrderId?: string | null;
  };
  assignedDriver?: { fullName: string } | null;
  assignedVehicle?: { truckNumber: string; displayName?: string | null } | null;
  documents: Array<{
    id: string;
    documentType: string;
    fileName: string;
    verificationStatus?: string | null;
    mimeType?: string | null;
    reviewComment?: string | null;
  }>;
  invoices?: Array<{ id: string; invoiceNumber: string; status: string }>;
};

function DocActions({ doc }: { doc: { id: string; fileName: string; mimeType?: string | null } }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const isPdf = doc.mimeType?.includes("pdf") || doc.fileName.toLowerCase().endsWith(".pdf");
  if (!doc.id) return <span className="text-muted-foreground">—</span>;

  return (
    <>
      <div className="flex items-center gap-2">
        <button type="button" className="p-1 rounded text-brand hover:bg-brand/10" title="Просмотр" onClick={() => setPreviewOpen(true)}>
          <Eye size={14} />
        </button>
        <a href={`/api/documents/${doc.id}?download=1`} download={doc.fileName} className="text-brand hover:underline text-xs whitespace-nowrap">
          Скачать
        </a>
      </div>
      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => setPreviewOpen(false)}>
          <div className="relative w-full max-w-4xl max-h-[90vh] rounded-2xl border border-border bg-surface shadow-xl overflow-hidden flex flex-col" onClick={(e) => e.stopPropagation()}>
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

function tripMeta(trip: CarrierDocumentTripRow) {
  const required = requiredDocsForOrder({
    orderSource: trip.order.orderSource,
    linkedPlatformOrderId: trip.order.linkedPlatformOrderId,
    requiredDocumentTypes: trip.order.requiredDocumentTypes,
  });
  const readyTypes = new Set(trip.documents.filter((d) => d.verificationStatus !== "rejected").map((d) => d.documentType));
  const missing = required.filter((type) => !readyTypes.has(type));
  const rejected = trip.documents.filter((d) => d.verificationStatus === "rejected");
  const containers = (trip.order.containerNumbers || []).filter(Boolean).join(", ");
  return { required, missing, rejected, ready: required.length - missing.length, total: required.length, containers };
}

export function CarrierDocumentsTable({ trips }: { trips: CarrierDocumentTripRow[] }) {
  const [search, setSearch] = useState("");
  const [openChecklist, setOpenChecklist] = useState<string | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const cols = useResizableColumns(TABLE_ID, {
    check: 4,
    orderNumber: 12,
    container: 10,
    driver: 10,
    route: 14,
    completeness: 10,
    status: 12,
    actions: 14,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);
  const w = cols.widths;
  const th = "pb-3 pr-3 font-medium text-muted-foreground";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return trips;
    return trips.filter((trip) => {
      const meta = tripMeta(trip);
      const aggStatus = aggregateDocStatus(trip.documents, meta.missing.length > 0);
      return [
        trip.order.orderNumber,
        meta.containers,
        formatOrderRoute(trip.order),
        trip.assignedDriver?.fullName,
        trip.assignedVehicle?.displayName,
        trip.assignedVehicle?.truckNumber,
        ...trip.documents.map((d) => d.fileName),
        aggStatus,
        VERIFICATION_STATUS_LABELS[aggStatus],
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [trips, search]);

  async function downloadArchive() {
    const ids = filtered
      .filter((t) => selected.includes(t.id))
      .flatMap((t) => t.documents.map((d) => d.id));
    if (!ids.length) return;
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "documents.zip";
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!trips.length) {
    return <p className="text-muted-foreground py-8 text-center">Нет выполненных заявок</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Input
          placeholder="Поиск по заявке, контейнеру, маршруту, водителю..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="max-w-md"
        />
        <Button variant="secondary" onClick={() => setSearch("")}>Сбросить</Button>
        <Button variant="secondary" disabled={!selected.length} onClick={() => void downloadArchive()}>
          <Download size={14} /> Архивом
        </Button>
        <a
          href={`/api/documents/bulk?tripIds=${(selected.length ? selected : filtered.map((t) => t.id)).join(",")}`}
          className="inline-flex"
        >
          <Button type="button" variant="secondary">
            <FileSpreadsheet size={14} /> Реестр
          </Button>
        </a>
      </div>
      <div className="overflow-x-auto">
        <table data-table-id={TABLE_ID} className="w-full table-fixed min-w-[1000px]" style={{ fontSize: `${fontSizePx}px` }}>
          <colgroup>
            {Object.entries(w).map(([k, pct]) => (
              <col key={k} style={{ width: `${pct}%` }} />
            ))}
          </colgroup>
          <thead>
            <tr className="border-b border-border text-left">
              <ResizableTh colKey="check" width={w.check} onResizeStart={cols.startResize} className={th}>
                <input
                  type="checkbox"
                  checked={filtered.length > 0 && selected.length === filtered.length}
                  onChange={(e) => setSelected(e.target.checked ? filtered.map((t) => t.id) : [])}
                />
              </ResizableTh>
              <ResizableTh colKey="orderNumber" width={w.orderNumber} onResizeStart={cols.startResize} className={th}>Рейс</ResizableTh>
              <ResizableTh colKey="container" width={w.container} onResizeStart={cols.startResize} className={th}>Контейнер</ResizableTh>
              <ResizableTh colKey="driver" width={w.driver} onResizeStart={cols.startResize} className={th}>Водитель / ТС</ResizableTh>
              <ResizableTh colKey="route" width={w.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
              <ResizableTh colKey="completeness" width={w.completeness} onResizeStart={cols.startResize} className={th}>Комплект</ResizableTh>
              <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
              <ResizableTh colKey="actions" width={w.actions} onResizeStart={cols.startResize} className={th}>Дальше</ResizableTh>
            </tr>
          </thead>
          <tbody>
            {filtered.map((trip) => {
              const meta = tripMeta(trip);
              const aggStatus = aggregateDocStatus(trip.documents, meta.missing.length > 0);
              const missingLabel = missingDocumentStatus("carrier").label;
              const open = openChecklist === trip.id;
              const financeReady = meta.total > 0 && meta.missing.length === 0 && trip.documents.every((d) => d.verificationStatus !== "rejected");

              return (
                <tr key={trip.id} className={`border-b border-border/50 align-top ${meta.missing.length ? "bg-red-50/40 dark:bg-red-500/5" : ""}`}>
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      checked={selected.includes(trip.id)}
                      onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, trip.id] : prev.filter((id) => id !== trip.id)))}
                    />
                  </td>
                  <td className="py-3 pr-3 font-medium">
                    <Link href={`/carrier/trips/${trip.id}`} className="text-brand hover:underline">
                      {trip.order.orderNumber}
                    </Link>
                  </td>
                  <td className="py-3 pr-3">{meta.containers || "—"}</td>
                  <td className="py-3 pr-3">
                    <div>{trip.assignedDriver?.fullName || "—"}</div>
                    <div className="text-xs text-muted-foreground">{trip.assignedVehicle?.displayName || trip.assignedVehicle?.truckNumber || "—"}</div>
                  </td>
                  <td className="py-3 pr-3">{formatOrderRoute(trip.order)}</td>
                  <td className="py-3 pr-3">
                    <button type="button" className="text-brand hover:underline" onClick={() => setOpenChecklist(open ? null : trip.id)}>
                      {meta.total ? completenessLabel(meta.ready, meta.total) : `${trip.documents.length} док.`}
                    </button>
                    {open && (
                      <ul className="mt-2 space-y-1 text-xs">
                        {meta.required.map((type) => {
                          const doc = trip.documents.find((d) => d.documentType === type);
                          const ok = Boolean(doc && doc.verificationStatus !== "rejected");
                          return (
                            <li key={type} className={ok ? "text-emerald-700" : "text-red-600"}>
                              {ok ? "✓" : "○"} {DOCUMENT_TYPE_LABELS[type] || type}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </td>
                  <td className="py-3 pr-3">
                    <Badge status={aggStatus} label={VERIFICATION_STATUS_LABELS[aggStatus] || missingLabel} />
                    {meta.missing.length > 0 && (
                      <p className="mt-1 text-xs text-red-600">Обязательный документ не загружен — {missingLabel}</p>
                    )}
                    {meta.rejected.map((doc) => (
                      <p key={doc.id} className="mt-1 text-xs text-red-600">
                        {DOCUMENT_TYPE_LABELS[doc.documentType]}: {rejectedDocumentHint(doc.reviewComment)}
                      </p>
                    ))}
                  </td>
                  <td className="py-3 pr-3">
                    {financeReady ? (
                      <div className="space-y-1">
                        <p className="text-[11px] text-muted-foreground">Документы приняты → счёт / УПД</p>
                        {trip.invoices?.[0] ? (
                          <Link href={`/carrier/finance`} className="text-xs text-brand hover:underline">
                            {trip.invoices[0].invoiceNumber}
                          </Link>
                        ) : (
                          <GenerateInvoiceButton tripId={trip.id} />
                        )}
                      </div>
                    ) : (
                      <Link href={`/carrier/trips/${trip.id}`} className="text-xs text-brand hover:underline">
                        Загрузить документы
                      </Link>
                    )}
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
