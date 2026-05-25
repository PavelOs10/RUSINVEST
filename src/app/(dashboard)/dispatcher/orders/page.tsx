import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { OrdersTable } from "@/components/features/tables";
import Link from "next/link";

export default async function DispatcherOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  await requireSession(["dispatcher", "admin"]);
  if (!(await requireSession(["dispatcher", "admin"]))) redirect("/login");

  const { status } = await searchParams;
  const where = status ? { status: status as import("@prisma/client").OrderStatus } : {};

  const orders = await prisma.order.findMany({
    where,
    include: { shipperCompany: { select: { companyName: true } } },
    orderBy: { createdAt: "desc" },
  });

  const statuses = ["new", "verified", "published", "assigned", "in_progress", "completed", "docs_pending", "closed"];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Заявки</h1>
      </div>

      <div className="flex flex-wrap gap-2">
        <Link href="/dispatcher/orders" className={`rounded-lg px-3 py-1.5 text-sm ${!status ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}>
          Все
        </Link>
        {statuses.map((s) => (
          <Link
            key={s}
            href={`/dispatcher/orders?status=${s}`}
            className={`rounded-lg px-3 py-1.5 text-sm capitalize ${status === s ? "bg-brand/15 text-brand" : "text-muted-foreground hover:bg-surface-hover"}`}
          >
            {s.replace("_", " ")}
          </Link>
        ))}
      </div>

      <Card>
        <OrdersTable orders={orders} basePath="/dispatcher" showShipper />
      </Card>
    </div>
  );
}
