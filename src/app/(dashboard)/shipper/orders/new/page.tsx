import { notFound, redirect } from "next/navigation";
import { NewOrderForm } from "@/components/features/new-order-form";
import { requireSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { serializeForClient } from "@/lib/serialize";

export const dynamic = "force-dynamic";

export default async function NewOrderPage({
  searchParams,
}: {
  searchParams: Promise<{ editId?: string; repeatFrom?: string }>;
}) {
  const session = await requireSession(["shipper"]);
  const { editId, repeatFrom } = await searchParams;
  let initialPayload: Record<string, unknown> | null = null;

  const sourceId = editId || repeatFrom || null;
  if (sourceId) {
    const order = await prisma.order.findUnique({
      where: { id: sourceId },
      include: {
        assignments: { select: { status: true } },
        trips: { select: { id: true } },
      },
    });
    if (!order || order.shipperCompanyId !== session.companyId) notFound();
    if (session.ownOrdersOnly && order.createdByUserId !== session.id) notFound();
    if (editId) {
      const confirmed = order.assignments.some((row) => row.status === "confirmed");
      if (confirmed || order.trips.length || order.markedForDeletion) {
        redirect(`/shipper/orders/${editId}`);
      }
    }
    const serialized = serializeForClient(order);
    const { trips: _trips, assignments: _assignments, ...fields } = serialized;
    initialPayload = fields;
  }

  return <NewOrderForm editOrderId={editId || null} repeatFromId={repeatFrom || null} initialPayload={initialPayload} />;
}
