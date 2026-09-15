import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TableCard } from "@/components/ui/table-card";
import { TripsTable } from "@/components/features/tables";
import Link from "next/link";

export default async function DispatcherTripsPage({
  searchParams,
}: {
  searchParams: Promise<{ filter?: string; status?: string }>;
}) {
  await requireSession(["dispatcher", "admin"]);
  const { filter, status } = await searchParams;

  const where: Record<string, unknown> = {};
  if (filter === "unassigned") where.carrierCompanyId = null;
  if (filter === "issues") where.issueFlag = true;
  if (filter === "route_change") where.routeChangeProposals = { some: { status: "proposed" } };
  if (filter === "active") {
    where.status = { in: ["accepted", "en_route", "at_pickup", "loaded", "at_dropoff", "unloaded", "returned"] };
  }
  if (status) where.status = status;

  const trips = await prisma.trip.findMany({
    where,
    include: {
      order: { select: { orderNumber: true, ratePrice: true } },
      carrierCompany: { select: { companyName: true } },
      assignedDriver: { select: { fullName: true } },
      assignedVehicle: {
        select: {
          truckNumber: true,
          displayName: true,
          makeModel: true,
          assignedTrailer: { select: { truckNumber: true, trailerNumber: true, displayName: true } },
        },
      },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Рейсы</h1>

      <div className="flex flex-wrap gap-2">
        {[
          { href: "/dispatcher/trips", label: "Все" },
          { href: "/dispatcher/trips?filter=active", label: "Активные" },
          { href: "/dispatcher/orders?queue=assign", label: "Без перевозчика" },
          { href: "/dispatcher/trips?filter=route_change", label: "Смена маршрута" },
          { href: "/dispatcher/problems", label: "Проблемные" },
        ].map((f) => (
          <Link key={f.href} href={f.href} className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:bg-surface-hover hover:text-foreground">
            {f.label}
          </Link>
        ))}
      </div>

      <TableCard tableId="dispatcher-trips" title="Рейсы" defaultFontSize={12}>
        <TripsTable trips={trips} basePath="/dispatcher" tableId="dispatcher-trips" />
      </TableCard>
    </div>
  );
}
