import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShipperDocumentsPage } from "@/components/features/shipper-documents-page";
import { serializeForClient } from "@/lib/serialize";

export default async function ShipperDocumentsRoute() {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");

  const orders = await prisma.order.findMany({
    where: { shipperCompanyId: session.companyId },
    select: { id: true, orderNumber: true, pickupCity: true, dropoffCity: true },
  });
  const orderMap = new Map(orders.map((o) => [o.id, o]));
  const orderIds = orders.map((o) => o.id);

  const documents = await prisma.document.findMany({
    where: {
      OR: [
        { entityType: "order", entityId: { in: orderIds } },
        { trip: { order: { shipperCompanyId: session.companyId } } },
      ],
    },
    include: {
      uploadedBy: { select: { fullName: true } },
      trip: {
        include: {
          order: { select: { id: true, orderNumber: true, pickupCity: true, dropoffCity: true } },
        },
      },
    },
    orderBy: { uploadedAt: "desc" },
  });

  const enriched = documents.map((doc) => ({
    ...doc,
    order: doc.entityType === "order" ? orderMap.get(doc.entityId) || null : null,
  }));

  return <ShipperDocumentsPage documents={serializeForClient(enriched)} />;
}
