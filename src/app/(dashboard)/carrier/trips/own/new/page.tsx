import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { CarrierOwnOrderForm } from "@/components/features/carrier-own-order-form";
import { serializeForClient } from "@/lib/serialize";

export default async function CarrierOwnOrderNewPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({
      where: { companyId: session.companyId },
      select: { id: true, truckNumber: true, displayName: true },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { companyId: session.companyId },
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Новая заявка</h1>
        <p className="text-muted-foreground">Собственный журнал перевозчика — заявка вне платформы RUSINVEST</p>
      </div>
      <Card>
        <CarrierOwnOrderForm
          vehicles={vehicles.map((v) => ({ id: v.id, label: v.displayName || v.truckNumber }))}
          drivers={drivers.map((d) => ({ id: d.id, label: d.fullName }))}
        />
      </Card>
    </div>
  );
}
