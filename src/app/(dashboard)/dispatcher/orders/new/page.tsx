import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { NewOrderForm } from "@/components/features/new-order-form";

export const dynamic = "force-dynamic";

export default async function DispatcherNewOrderPage() {
  await requireSession(["dispatcher", "admin"]);
  const shippers = await prisma.company.findMany({
    where: { companyType: { in: ["shipper", "mixed"] }, status: "active" },
    select: { id: true, companyName: true },
    orderBy: { companyName: "asc" },
  });
  return <NewOrderForm basePath="/dispatcher" shipperOptions={shippers} />;
}
