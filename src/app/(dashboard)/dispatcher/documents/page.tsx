import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { Card, Badge } from "@/components/ui";
import { DocumentReviewButtons } from "@/components/features/document-upload";
import { DocumentPreviewButton } from "@/components/features/document-preview-button";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { formatDate } from "@/lib/utils";
import { computeTripKit, TRIP_KIT_STATUS_LABELS } from "@/lib/trip-document-kit";
import Link from "next/link";

export default async function DispatcherDocumentsPage() {
  await requireSession(["dispatcher", "admin"]);

  const [documents, kitTrips] = await Promise.all([
    prisma.document.findMany({
    include: {
      uploadedBy: { select: { fullName: true } },
          trip: {
            select: {
              order: { select: { orderNumber: true, orderSource: true, linkedPlatformOrderId: true, containerNumbers: true } },
              carrierCompany: { select: { companyName: true, phone: true } },
              assignedDriver: { select: { fullName: true } },
            },
          },
    },
    orderBy: { uploadedAt: "desc" },
    take: 100,
    }),
    prisma.trip.findMany({
      where: {
        carrierCompanyId: { not: null },
        order: { orderSource: "platform", markedForDeletion: false },
        status: { in: ["awaiting_documents", "completed", "unloaded", "returned"] },
      },
      include: {
        order: {
          select: {
            orderNumber: true,
            orderSource: true,
            linkedPlatformOrderId: true,
            requiredDocumentTypes: true,
            optionalDocumentTypes: true,
            orderDirection: true,
            pickupType: true,
          },
        },
        documents: {
          where: { markedForDeletion: false },
          select: {
            documentType: true,
            verificationStatus: true,
            markedForDeletion: true,
            version: true,
            originalRequired: true,
            copyKind: true,
            originalStatus: true,
            uploadedAt: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      take: 40,
    }),
  ]);

  // Documents attached directly to an order (entityType === "order") have no
  // trip relation, so resolve their order number separately.
  const orderEntityIds = documents
    .filter((d) => d.entityType === "order")
    .map((d) => d.entityId);
  const orders = orderEntityIds.length
    ? await prisma.order.findMany({
        where: { id: { in: orderEntityIds } },
        select: { id: true, orderNumber: true, containerNumbers: true },
      })
    : [];
  const orderMap = new Map(orders.map((o) => [o.id, o]));

  const visible = documents.filter((d) => {
    const source = d.trip?.order?.orderSource;
    if (source === "carrier_own" && !d.sharedWithRusinvest) return false;
    return true;
  });

  const pending = visible.filter(
    (d) => d.verificationStatus === "uploaded" || d.verificationStatus === "under_review"
  );

  const kits = kitTrips.map((trip) => {
    const summary = computeTripKit({
      order: trip.order,
      documents: trip.documents,
      completedAt: trip.actualArrivalAt,
      deadlineHours: 0,
    });
    return {
      tripId: trip.id,
      orderNumber: trip.order.orderNumber,
      kitStatus: summary.kitStatus,
      kitLabel: TRIP_KIT_STATUS_LABELS[summary.kitStatus],
      requiredDone: summary.slots.filter((s) => s.required && s.doc?.verificationStatus === "approved").length,
      requiredTotal: summary.slots.filter((s) => s.required).length,
    };
  });
  const clientReady = kits.filter((k) => k.kitStatus === "confirmed").length;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Документы</h1>
      <p className="text-muted-foreground">
        На проверке: {pending.length}. Клиентская готовность = подтверждённый комплект: {clientReady} из {kits.length}.
      </p>
      {kits.length > 0 && (
        <Card title="Комплект по рейсам">
          <p className="mb-3 text-xs text-muted-foreground">
            Состав комплекта задаётся заявкой. SLA и рейтинг по сроку загрузки не считаются.
          </p>
          <ul className="space-y-2 text-sm">
            {kits.map((k) => (
              <li key={k.tripId} className="flex flex-wrap items-center justify-between gap-2">
                <Link href={`/dispatcher/trips/${k.tripId}`} className="text-brand hover:underline">
                  {k.orderNumber}
                </Link>
                <span className="text-muted-foreground">
                  {k.kitLabel} · {k.requiredDone}/{k.requiredTotal}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card title="Все документы">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="pb-3 pr-3">Заявка</th>
                <th className="pb-3 pr-3">Контейнер</th>
                <th className="pb-3 pr-3">Перевозчик</th>
                <th className="pb-3 pr-3">Водитель</th>
                <th className="pb-3 pr-3">Тип</th>
                <th className="pb-3 pr-3">Файл</th>
                <th className="pb-3 pr-3">Дата</th>
                <th className="pb-3 pr-3">Статус</th>
                <th className="pb-3 pr-3">Действия</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((d) => {
                const orderNumber =
                  d.trip?.order?.orderNumber ?? orderMap.get(d.entityId)?.orderNumber ?? "—";
                const containers =
                  (d.trip?.order?.containerNumbers || orderMap.get(d.entityId)?.containerNumbers || []).filter(Boolean);
                const carrier = d.trip?.carrierCompany;
                return (
                  <tr key={d.id} className="border-b border-border/50 align-top">
                    <td className="py-3 pr-3 font-medium">{orderNumber}</td>
                    <td className="py-3 pr-3">{containers.join(", ") || "—"}</td>
                    <td className="py-3 pr-3">
                      {carrier ? (
                        <div className="flex flex-col">
                          <span>{carrier.companyName}</span>
                          {carrier.phone && (
                            <span className="text-xs text-muted-foreground">{carrier.phone}</span>
                          )}
                        </div>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="py-3 pr-3">{d.trip?.assignedDriver?.fullName || "—"}</td>
                    <td className="py-3 pr-3">
                      {DOCUMENT_TYPE_LABELS[d.documentType] || d.documentType}
                    </td>
                    <td className="py-3 pr-3 max-w-[180px] truncate">{d.fileName}</td>
                    <td className="py-3 pr-3 whitespace-nowrap">{formatDate(d.uploadedAt)}</td>
                    <td className="py-3 pr-3">
                      <Badge
                        status={d.verificationStatus}
                        label={VERIFICATION_STATUS_LABELS[d.verificationStatus] || d.verificationStatus}
                      />
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <DocumentPreviewButton id={d.id} fileName={d.fileName} mimeType={d.mimeType} />
                        <a
                          href={`/api/documents/${d.id}?download=1`}
                          download={d.fileName}
                          className="text-xs text-brand hover:underline"
                        >
                          Скачать
                        </a>
                        <DocumentReviewButtons id={d.id} status={d.verificationStatus} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {!visible.length && (
            <p className="text-muted-foreground py-8 text-center">Документов нет</p>
          )}
        </div>
      </Card>
    </div>
  );
}
