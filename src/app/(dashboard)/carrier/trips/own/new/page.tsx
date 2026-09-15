import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card } from "@/components/ui";
import { CarrierOwnOrderForm } from "@/components/features/carrier-own-order-form";
import { listOperationBans } from "@/lib/fleet-problem-service";

export default async function CarrierOwnOrderNewPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const [vehicles, drivers, company, bans] = await Promise.all([
    prisma.vehicle.findMany({
      where: { companyId: session.companyId },
      select: {
        id: true,
        truckNumber: true,
        trailerNumber: true,
        displayName: true,
        makeModel: true,
        vehicleKind: true,
        assignedTrailerId: true,
        vin: true,
      },
      orderBy: { truckNumber: "asc" },
    }),
    prisma.driver.findMany({
      where: { companyId: session.companyId },
      select: { id: true, fullName: true, assignedVehicleId: true, phone: true, inn: true, licenseNumber: true },
      orderBy: { fullName: "asc" },
    }),
    prisma.company.findUnique({
      where: { id: session.companyId },
      select: { companyName: true, inn: true, phone: true },
    }),
    listOperationBans(session.companyId),
  ]);
  const banByVehicle = new Map(bans.filter((b) => b.vehicleId).map((b) => [b.vehicleId as string, b]));

  const plate = (v: {
    truckNumber: string;
    trailerNumber?: string | null;
    displayName?: string | null;
    makeModel?: string | null;
  }) => [v.makeModel || v.displayName, v.trailerNumber || v.truckNumber].filter(Boolean).join(" ");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Заявка (создание)</h1>
        <p className="text-muted-foreground">Собственный журнал перевозчика — заявка вне платформы РУСИНВЕСТ</p>
      </div>
      <Card>
        <CarrierOwnOrderForm
          trucks={vehicles
            .filter((v) => v.vehicleKind !== "trailer")
            .map((v) => {
              const ban = banByVehicle.get(v.id);
              return {
                id: v.id,
                label: plate(v),
                assignedTrailerId: v.assignedTrailerId,
                vin: v.vin,
                operationBan: Boolean(ban),
                operationBanProblem: ban ? { id: ban.id, number: ban.number, title: ban.title } : null,
              };
            })}
          trailers={vehicles
            .filter((v) => v.vehicleKind === "trailer")
            .map((v) => ({ id: v.id, label: plate(v), vin: v.vin }))}
          drivers={drivers.map((d) => ({
            id: d.id,
            label: d.fullName,
            assignedVehicleId: d.assignedVehicleId,
            phone: d.phone,
            inn: d.inn,
            licenseNumber: d.licenseNumber,
          }))}
          initial={{
            myOrganization: company?.companyName || session.companyName,
            myOrganizationInn: company?.inn || "",
            myOrganizationPhone: company?.phone || "",
          }}
        />
      </Card>
    </div>
  );
}
