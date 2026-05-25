import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShipperDocumentsPage } from "@/components/features/shipper-documents-page";
import { serializeForClient } from "@/lib/serialize";

export default async function ShippingLineDocumentsPage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { shippingLineName: true },
  });

  const orders = await prisma.order.findMany({
    where: company?.shippingLineName ? { shippingLine: company.shippingLineName } : { id: "__none__" },
    select: { id: true, orderNumber: true, pickupCity: true, dropoffCity: true },
  });
  const orderMap = new Map(orders.map((o) => [o.id, o]));
  const orderIds = orders.map((o) => o.id);

  const documents = orderIds.length
    ? await prisma.document.findMany({
        where: {
          OR: [
            { entityType: "order", entityId: { in: orderIds } },
            { trip: { order: { shippingLine: company?.shippingLineName || "" } } },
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
      })
    : [];

  const enriched = documents.map((doc) => ({
    ...doc,
    order: doc.entityType === "order" ? orderMap.get(doc.entityId) || null : null,
  }));

  return <ShipperDocumentsPage documents={serializeForClient(enriched)} />;
}
