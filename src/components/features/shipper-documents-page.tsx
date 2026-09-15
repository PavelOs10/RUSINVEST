"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import JSZip from "jszip";
import { Card, Input, Button, Badge } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { DocumentListItem } from "@/components/features/document-upload";
import { Pagination, paginate } from "@/components/ui/pagination";
import { VERIFICATION_STATUS_LABELS, DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { Download, Eye } from "lucide-react";

type DocItem = {
  id: string;
  fileName: string;
  documentType: string;
  entityType: string;
  entityId: string;
  verificationStatus: string;
  uploadedAt?: string | Date;
  mimeType?: string;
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

const TABS = [
  { id: "all", label: "Подтверждённые" },
] as const;

type TabId = (typeof TABS)[number]["id"];

const PAGE_SIZE = 20;

function tabFilter(doc: DocItem, tab: TabId) {
  if (tab === "all") return true;
  if (tab === "under_review") return ["uploaded", "under_review"].includes(doc.verificationStatus);
  if (tab === "approved") return doc.verificationStatus === "approved";
  return doc.verificationStatus === "rejected";
}

export function ShipperDocumentsPage({ documents }: { documents: DocItem[] }) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<TabId>("all");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [page, setPage] = useState(1);
  const [downloading, setDownloading] = useState(false);

  const enriched = useMemo(
    () =>
      documents.map((doc) => {
        const order = doc.order || doc.trip?.order;
        return {
          ...doc,
          orderNumber: order?.orderNumber || "—",
          route: order ? `${order.pickupCity} → ${order.dropoffCity}` : "—",
          orderId: order?.id,
        };
      }),
    [documents]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((d) => {
      if (!tabFilter(d, tab)) return false;
      if (!q) return true;
      return [
        d.orderNumber,
        d.route,
        d.fileName,
        d.documentType,
        DOCUMENT_TYPE_LABELS[d.documentType],
        d.uploadedBy?.fullName,
        VERIFICATION_STATUS_LABELS[d.verificationStatus],
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [enriched, search, tab]);

  const { slice, totalPages, safePage } = useMemo(
    () => paginate(filtered, page, PAGE_SIZE),
    [filtered, page]
  );

  function toggleAll(checked: boolean) {
    if (checked) setSelected(new Set(slice.map((d) => d.id)));
    else setSelected(new Set());
  }

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function downloadZip() {
    if (!selected.size) return;
    setDownloading(true);
    try {
      const zip = new JSZip();
      for (const id of selected) {
        const doc = enriched.find((d) => d.id === id);
        if (!doc) continue;
        const res = await fetch(`/api/documents/${id}?download=1`);
        if (!res.ok) continue;
        const blob = await res.blob();
        zip.file(doc.fileName, blob);
      }
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement("a");
      a.href = url;
      a.download = `documents-${new Date().toISOString().slice(0, 10)}.zip`;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setDownloading(false);
    }
  }

  const allSelected = slice.length > 0 && slice.every((d) => selected.has(d.id));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Документы</h1>

      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              setPage(1);
            }}
            className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
              tab === t.id ? "bg-brand text-white" : "bg-surface-elevated border border-border text-muted-foreground"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input
            placeholder="Поиск по № заявки, маршруту, файлу..."
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            className="max-w-md"
          />
          <Button variant="secondary" onClick={() => setSearch("")}>
            Сбросить
          </Button>
          <Button
            variant="outline"
            className="gap-1.5"
            disabled={!selected.size || downloading}
            onClick={downloadZip}
          >
            <Download size={16} />
            {downloading ? "Скачивание..." : `Скачать выбранные (ZIP)${selected.size ? ` · ${selected.size}` : ""}`}
          </Button>
        </div>

        <p className="text-sm text-muted-foreground mb-3">
          Найдено документов: <span className="font-semibold text-foreground">{filtered.length}</span>
        </p>

        <TableCard tableId="shipper-documents" title="Реестр документов" defaultFontSize={12}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="pb-3 pr-3 w-10">
                    <input
                      type="checkbox"
                      checked={allSelected}
                      onChange={(e) => toggleAll(e.target.checked)}
                      aria-label="Выбрать все"
                    />
                  </th>
                  <th className="pb-3 pr-3">Заявка</th>
                  <th className="pb-3 pr-3">Маршрут</th>
                  <th className="pb-3 pr-3">Тип</th>
                  <th className="pb-3 pr-3">Файл</th>
                  <th className="pb-3 pr-3">Дата</th>
                  <th className="pb-3 pr-3">Статус</th>
                  <th className="pb-3 pr-3">Действия</th>
                </tr>
              </thead>
              <tbody>
                {slice.map((doc) => (
                  <tr key={doc.id} className="border-b border-border/50 align-top">
                    <td className="py-3 pr-3">
                      <input
                        type="checkbox"
                        checked={selected.has(doc.id)}
                        onChange={() => toggleOne(doc.id)}
                        aria-label={`Выбрать ${doc.fileName}`}
                      />
                    </td>
                    <td className="py-3 pr-3 font-medium text-brand">
                      {doc.orderId ? (
                        <Link href={`/shipper/orders/${doc.orderId}`} className="hover:underline">
                          {doc.orderNumber}
                        </Link>
                      ) : (
                        doc.orderNumber
                      )}
                    </td>
                    <td className="py-3 pr-3">{doc.route}</td>
                    <td className="py-3 pr-3">{DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}</td>
                    <td className="py-3 pr-3 max-w-[180px] truncate">{doc.fileName}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">
                      {doc.uploadedAt ? formatDate(doc.uploadedAt) : "—"}
                    </td>
                    <td className="py-3 pr-3">
                      <Badge
                        status={doc.verificationStatus}
                        label={VERIFICATION_STATUS_LABELS[doc.verificationStatus] || doc.verificationStatus}
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <a
                          href={`/api/documents/${doc.id}?inline=1`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-brand hover:underline"
                          title="Открыть в новой вкладке"
                        >
                          <Eye size={14} /> Просмотреть
                        </a>
                        <a
                          href={`/api/documents/${doc.id}?download=1`}
                          download={doc.fileName}
                          className="inline-flex items-center gap-1 text-xs text-brand hover:underline"
                          title="Скачать файл"
                        >
                          <Download size={14} /> Скачать
                        </a>
                        <button
                          type="button"
                          className="text-xs text-brand hover:underline"
                          onClick={() => router.refresh()}
                        >
                          Обновить
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!slice.length && <p className="text-muted-foreground py-8 text-center">Документов не найдено</p>}
            <Pagination page={safePage} totalPages={totalPages} onPage={setPage} totalItems={filtered.length} />
          </div>
        </TableCard>
      </Card>
    </div>
  );
}
