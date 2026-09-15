import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShipperTripDocumentsPage } from "@/components/features/shipper-trip-documents-page";
import { serializeForClient } from "@/lib/serialize";
import { computeTripKit, TRIP_KIT_STATUS_LABELS } from "@/lib/trip-document-kit";

export const dynamic = "force-dynamic";

export default async function ShipperDocumentsRoute({
  searchParams,
}: {
  searchParams: Promise<{ tripId?: string; q?: string; kit?: string; from?: string; to?: string }>;
}) {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");
  const { tripId, q, kit, from, to } = await searchParams;
  const fromDate = from ? new Date(`${from}T00:00:00`) : null;
  const toDate = to ? new Date(`${to}T23:59:59.999`) : null;

  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { tripDocumentDeadlineHours: true },
  });

  const createdAt: { gte?: Date; lte?: Date } = {};
  if (fromDate && !Number.isNaN(fromDate.getTime())) createdAt.gte = fromDate;
  if (toDate && !Number.isNaN(toDate.getTime())) createdAt.lte = toDate;

  const trips = await prisma.trip.findMany({
    where: {
      order: {
        shipperCompanyId: session.companyId,
        orderSource: "platform",
        markedForDeletion: false,
        ...(session.ownOrdersOnly ? { createdByUserId: session.id } : {}),
      },
      carrierCompanyId: { not: null },
      ...(tripId ? { id: tripId } : {}),
      ...(Object.keys(createdAt).length ? { createdAt } : {}),
    },
    include: {
      order: {
        select: {
          id: true,
          orderNumber: true,
          pickupCity: true,
          dropoffCity: true,
          containerNumbers: true,
          requiredDocumentTypes: true,
          optionalDocumentTypes: true,
          orderDirection: true,
          pickupType: true,
          orderSource: true,
        },
      },
      documents: {
        where: { verificationStatus: "approved", markedForDeletion: false },
        include: { uploadedBy: { select: { fullName: true } } },
        orderBy: { uploadedAt: "desc" },
      },
    },
    orderBy: { createdAt: "desc" },
    take: 100,
  });

  const rows = trips
    .map((trip) => {
      const summary = computeTripKit({
        order: trip.order,
        documents: trip.documents,
        completedAt: trip.actualArrivalAt,
        deadlineHours: company?.tripDocumentDeadlineHours,
      });
      const required = summary.slots.filter((s) => s.required);
      const requiredDone = required.filter((s) => s.doc?.verificationStatus === "approved").length;
      return {
        tripId: trip.id,
        orderId: trip.order.id,
        orderNumber: trip.order.orderNumber,
        route: `${trip.order.pickupCity} → ${trip.order.dropoffCity}`,
        container: (trip.order.containerNumbers || []).join(", "),
        kitStatus: summary.kitStatus,
        kitLabel: TRIP_KIT_STATUS_LABELS[summary.kitStatus] || summary.kitStatusLabel,
        complete: summary.kitStatus === "confirmed",
        requiredDone,
        requiredTotal: required.length,
        documents: trip.documents.map((d) => ({
          id: d.id,
          fileName: d.fileName,
          documentType: d.documentType,
          verificationStatus: d.verificationStatus,
          uploadedAt: d.uploadedAt,
          originalStatus: d.originalStatus,
          mimeType: d.mimeType,
        })),
      };
    })
    .filter((row) => {
      if (kit && kit !== "all") {
        if (kit === "complete" && !row.complete) return false;
        if (kit === "incomplete" && row.complete) return false;
      }
      if (!q) return true;
      const needle = q.toLowerCase();
      return [row.orderNumber, row.route, row.container].some((v) => v.toLowerCase().includes(needle));
    });

  return (
    <ShipperTripDocumentsPage
      rows={serializeForClient(rows)}
      focusedTripId={tripId || null}
      from={from || ""}
      to={to || ""}
    />
  );
}
