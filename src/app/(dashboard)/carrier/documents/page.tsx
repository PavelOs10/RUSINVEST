import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { CarrierTripDocumentsPage, type CarrierTripRow } from "@/components/features/carrier-trip-documents-page";
import { CarrierInvoicesPage } from "@/components/features/carrier-invoices-page";
import { ReconciliationSection } from "@/components/features/reconciliation-section";
import { serializeForClient } from "@/lib/serialize";

export default async function CarrierDocumentsPage({
  searchParams,
}: {
  searchParams: Promise<{ type?: string; trip?: string; tripId?: string }>;
}) {
  const { type, trip, tripId } = await searchParams;
  const openTrip = trip || tripId;

  if (type === "reconciliation") {
    return <ReconciliationSection />;
  }

  if (type === "upd") {
    await requireSession(["carrier_owner"]);
    return <CarrierInvoicesPage />;
  }

  const session = await requireSession(["carrier_owner"]);

  const [trips, company] = await Promise.all([
    prisma.trip.findMany({
      where: {
        carrierCompanyId: session!.companyId,
        status: { in: ["unloaded", "returned", "awaiting_documents", "completed"] },
      },
      include: {
        order: {
          include: {
            shipperCompany: { select: { companyName: true } },
            carrierCustomer: { select: { name: true } },
          },
        },
        assignedDriver: { select: { fullName: true } },
        assignedVehicle: { select: { truckNumber: true, displayName: true } },
        documents: {
          include: {
            uploadedBy: { select: { fullName: true } },
            versions: { orderBy: { version: "desc" } },
          },
          orderBy: { uploadedAt: "desc" },
        },
        invoices: {
          where: { markedForDeletion: false },
          select: { id: true, invoiceNumber: true, updNumber: true, status: true, documentKind: true },
          orderBy: { createdAt: "desc" },
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    prisma.company.findUnique({
      where: { id: session!.companyId },
      select: { tripDocumentDeadlineHours: true, blockPaymentUntilDocsConfirmed: true },
    }),
  ]);

  return (
    <CarrierTripDocumentsPage
      trips={serializeForClient(trips) as unknown as CarrierTripRow[]}
      deadlineHours={company?.tripDocumentDeadlineHours ?? 72}
      blockPayment={company?.blockPaymentUntilDocsConfirmed ?? true}
      initialTripId={openTrip}
    />
  );
}
