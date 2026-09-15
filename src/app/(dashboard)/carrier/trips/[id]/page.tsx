import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { TripTimeline } from "@/components/features/tables";
import { CarrierOwnOrderForm } from "@/components/features/carrier-own-order-form";
import { OrderMapCard } from "@/components/features/order-map-card";
import { TripFinanceCard } from "@/components/features/trip-finance-card";
import { lastGeoPoint } from "@/lib/trip-geo";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { tripFinanceBreakdown } from "@/lib/services";
import { serializeForClient, toTripActionProps } from "@/lib/serialize";
import { parseEtrnParticipants } from "@/lib/etrn-ruleset";
import { listOperationBans } from "@/lib/fleet-problem-service";
import Link from "next/link";
import { TripPortPassBanner } from "@/components/features/trip-port-pass-banner";
import { DeletionBanner } from "@/components/features/trash-page";
import { TripProblemPanel } from "@/components/features/trip-problem-panel";
import { RouteChangePanel } from "@/components/features/route-change-panel";
import { ManualPositionForm } from "@/components/features/manual-position-form";

export default async function CarrierTripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner", "admin"]);
  const { id } = await params;

  const trip = await prisma.trip.findUnique({
    where: { id },
    include: {
      order: {
        include: {
          routePoints: { orderBy: { sortOrder: "asc" } },
          carrierCustomer: { include: { contacts: true } },
          shipperCompany: { select: { companyName: true, inn: true, phone: true, email: true, address: true, contactPerson: true } },
        },
      },
      carrierCompany: true,
      assignedDriver: true,
      assignedVehicle: {
        include: { assignedTrailer: { select: { id: true, truckNumber: true, trailerNumber: true } } },
      },
      events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
      documents: { include: { uploadedBy: { select: { fullName: true } } } },
      financeRecord: {
        include: { payments: { orderBy: { paidAt: "desc" }, include: { createdBy: { select: { fullName: true } } } } },
      },
      invoices: true,
    },
  });

  if (!trip) notFound();

  const isOwnOrder = trip.order.orderSource === "carrier_own";
  const isAvailable = !trip.carrierCompanyId && trip.order.status === "published";
  const isOwn = trip.carrierCompanyId === session!.companyId;
  const isAdmin = session!.role === "admin";

  if (!isAdmin && !isAvailable && !isOwn) notFound();
  if (isOwnOrder && !isOwn && !isAdmin) notFound();

  const [vehicles, drivers, bans] = await Promise.all([
    prisma.vehicle.findMany({ where: { companyId: trip.carrierCompanyId || session!.companyId } }),
    prisma.driver.findMany({ where: { companyId: trip.carrierCompanyId || session!.companyId } }),
    listOperationBans(trip.carrierCompanyId || session!.companyId),
  ]);
  const banByVehicle = new Map(bans.filter((b) => b.vehicleId).map((b) => [b.vehicleId as string, b]));

  const finance = await tripFinanceBreakdown(trip);
  const canSeeFinance = isOwn || isAdmin;
  const useRichForm = isOwnOrder || ((isOwn || isAdmin) && !isAvailable);

  const containerFromOrder = (trip.order.containerNumbers || []).filter(Boolean).join(", ");
  const mappedRoutePoints =
    trip.order.routePoints.length > 0
      ? trip.order.routePoints.map((p) => ({
          id: p.id,
          pointType: p.pointType,
          plannedDate: p.plannedDate ? new Date(p.plannedDate).toISOString().slice(0, 10) : "",
          timeFrom: p.timeFrom || "",
          timeTo: p.timeTo || "",
          portCode: p.portCode || "",
          city: p.city || "",
          address: p.address || "",
          containerType: p.containerType || "",
          weightTons: p.weightTons != null ? String(p.weightTons) : "",
          cargoName: p.cargoName || "",
          extras: p.extras || "",
          notes: (p as { notes?: string | null }).notes || "",
        }))
      : [
          {
            pointType: "loading",
            plannedDate: trip.order.readyDate ? new Date(trip.order.readyDate).toISOString().slice(0, 10) : "",
            timeFrom: "",
            timeTo: "",
            portCode: trip.order.portCode || "",
            city: trip.order.pickupCity || "",
            address: trip.order.pickupAddress || "",
            containerType: trip.order.containerTypeDetailed || "",
            weightTons: trip.order.cargoWeight != null ? String(trip.order.cargoWeight) : "",
            cargoName: trip.order.cargoName || "",
            extras: containerFromOrder,
            notes: "",
          },
          {
            pointType: "unloading",
            plannedDate: "",
            timeFrom: "",
            timeTo: "",
            portCode: "",
            city: trip.order.dropoffCity || "",
            address: trip.order.dropoffAddress || "",
            containerType: trip.order.containerTypeDetailed || "",
            weightTons: trip.order.cargoWeight != null ? String(trip.order.cargoWeight) : "",
            cargoName: trip.order.cargoName || "",
            extras: containerFromOrder,
            notes: "",
          },
          ...(trip.order.returnContainerRequired
            ? [
                {
                  pointType: "empty_return",
                  plannedDate: "",
                  timeFrom: "",
                  timeTo: "",
                  portCode: trip.order.portCode || "",
                  city: trip.order.pickupCity || "",
                  address: "",
                  containerType: trip.order.containerTypeDetailed || "",
                  weightTons: "",
                  cargoName: "",
                  extras: containerFromOrder,
                  notes: "",
                },
              ]
            : []),
        ];

    const isPlatformOrder = trip.order.orderSource !== "carrier_own";
    const formInitial = serializeForClient({
    externalCustomerName:
      trip.order.externalCustomerName || (isPlatformOrder ? trip.order.shipperCompany?.companyName : null) || trip.order.carrierCustomer?.name,
    externalCustomerPhone: trip.order.externalCustomerPhone || (isPlatformOrder ? null : trip.order.shipperCompany?.phone),
    externalCustomerInn: trip.order.externalCustomerInn || trip.order.shipperCompany?.inn || trip.order.carrierCustomer?.inn,
    carrierCustomerId: trip.order.carrierCustomerId,
    customerContactName: trip.order.customerContactName || (isPlatformOrder ? null : trip.order.shipperCompany?.contactPerson),
    customerContactPhone: trip.order.customerContactPhone || (isPlatformOrder ? null : trip.order.shipperCompany?.phone),
    customerContactEmail: trip.order.customerContactEmail || (isPlatformOrder ? null : trip.order.shipperCompany?.email),
    paymentForm: isPlatformOrder ? null : trip.order.paymentForm,
    paymentConditions: isPlatformOrder ? null : trip.order.paymentConditions,
    deferredPayment: isPlatformOrder ? null : trip.order.deferredPayment,
    linkedPlatformOrderId: trip.order.linkedPlatformOrderId,
    transportStatus: trip.order.transportStatus,
    specialRequirements: trip.order.specialRequirements,
    orderDirection: trip.order.orderDirection,
    portCode: trip.order.portCode,
    terminal: trip.order.terminal,
    pickupCity: trip.order.pickupCity,
    pickupAddress: trip.order.pickupAddress,
    dropoffCity: trip.order.dropoffCity,
    dropoffAddress: trip.order.dropoffAddress,
    readyDate: trip.order.readyDate,
    ratePrice: Number(trip.order.ratePrice),
    rateUnit: trip.order.rateUnit,
    paymentTerms: isPlatformOrder ? null : trip.order.paymentTerms,
    cargoName: trip.order.cargoName,
    distanceKm: trip.order.distanceKm,
    actualDistanceKm: trip.order.actualDistanceKm,
    assignedVehicleId: trip.assignedVehicleId,
    assignedTrailerId: trip.assignedVehicle?.assignedTrailerId || trip.assignedVehicle?.assignedTrailer?.id,
    assignedDriverId: trip.assignedDriverId,
    assignedDriver2Id: trip.assignedDriver2Id,
    carrierInternalNumber: trip.order.carrierInternalNumber,
    orderNumber: trip.order.orderNumber,
    createdAt: trip.order.createdAt,
    myOrganization: trip.carrierCompany?.companyName,
    myOrganizationInn: trip.carrierCompany?.inn,
    myOrganizationPhone: trip.carrierCompany?.phone,
    transportParticipants: parseEtrnParticipants(trip.order.transportParticipants),
    requiredDocumentTypes: trip.order.requiredDocumentTypes,
    containerNumbers: trip.order.containerNumbers,
    routePoints: mappedRoutePoints,
    documents: trip.documents.map((d) => ({
      id: d.id,
      documentType: d.documentType,
      fileName: d.fileName,
      verificationStatus: d.verificationStatus,
      reviewComment: d.reviewComment,
      uploadedAt: d.uploadedAt.toISOString(),
      uploadedBy: d.uploadedBy || undefined,
    })),
    finance: trip.financeRecord
      ? {
          driverPayment: trip.financeRecord.driverPayment != null ? Number(trip.financeRecord.driverPayment) : null,
          fuelCostEstimate:
            trip.financeRecord.fuelCostEstimate != null ? Number(trip.financeRecord.fuelCostEstimate) : null,
          platonCost: trip.financeRecord.platonCost != null ? Number(trip.financeRecord.platonCost) : null,
          avtodorCost: trip.financeRecord.avtodorCost != null ? Number(trip.financeRecord.avtodorCost) : null,
          perDiemCost: trip.financeRecord.perDiemCost != null ? Number(trip.financeRecord.perDiemCost) : null,
          repairCost: trip.financeRecord.repairCost != null ? Number(trip.financeRecord.repairCost) : null,
          extraCosts: trip.financeRecord.extraCosts != null ? Number(trip.financeRecord.extraCosts) : null,
          clientDueDate: trip.financeRecord.clientDueDate,
          clientPaidAt: trip.financeRecord.clientPaidAt,
        }
      : null,
  });

  const formTrucks = vehicles
    .filter((v) => v.vehicleKind !== "trailer")
    .map((v) => {
      const ban = banByVehicle.get(v.id);
      return {
        id: v.id,
        label: [v.makeModel || v.displayName, v.truckNumber].filter(Boolean).join(" "),
        assignedTrailerId: v.assignedTrailerId,
        vin: v.vin,
        operationBan: Boolean(ban),
        operationBanProblem: ban ? { id: ban.id, number: ban.number, title: ban.title } : null,
      };
    });
  const formTrailers = vehicles
    .filter((v) => v.vehicleKind === "trailer")
    .map((v) => ({
      id: v.id,
      label: [v.makeModel || v.displayName, v.trailerNumber || v.truckNumber].filter(Boolean).join(" "),
      vin: v.vin,
    }));
  const formDrivers = drivers.map((d) => ({
    id: d.id,
    label: d.fullName,
    assignedVehicleId: d.assignedVehicleId,
    phone: d.phone,
    inn: d.inn,
    licenseNumber: d.licenseNumber,
  }));
  const vehiclesForActions = vehicles.map((v) => {
    const ban = banByVehicle.get(v.id);
    return {
      ...v,
      operationBan: Boolean(ban),
      operationBanProblem: ban ? { id: ban.id, number: ban.number, title: ban.title } : null,
    };
  });

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <Link href="/carrier/trips" className="text-sm text-brand hover:underline">
            ← Мои заявки
          </Link>
          <h1 className="text-2xl font-bold">
            {isOwnOrder
              ? `Заявка ${trip.order.carrierInternalNumber || trip.order.orderNumber}`
              : `Рейс ${trip.order.orderNumber}`}
          </h1>
          {!isOwnOrder && (
            <p className="text-muted-foreground">
              {trip.startCity} → {trip.endCity}
            </p>
          )}
        </div>
        <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
      </div>

      {(trip.order.markedForDeletion ||
        trip.documents.some((d) => d.markedForDeletion) ||
        trip.invoices.some((i) => i.markedForDeletion)) && (
        <DeletionBanner deletedAt={trip.order.deletionRequestedAt?.toISOString() ?? null} />
      )}

      {(isOwn || isAdmin) && trip.status !== "completed" && <TripPortPassBanner tripId={trip.id} />}

      {(isOwn || isAdmin) && trip.status !== "completed" && <ManualPositionForm tripId={trip.id} />}
      {(isOwn || isAdmin) && (
        <TripProblemPanel tripId={trip.id} basePath="/carrier/problems" />
      )}
      {(isOwn || isAdmin) && isPlatformOrder && (
        <RouteChangePanel
          tripId={trip.id}
          canPropose
          canReview={false}
          currentPoints={trip.order.routePoints || []}
        />
      )}

      {trip.status !== "completed" && !useRichForm && (
        <OrderMapCard order={trip.order} extraPoints={lastGeoPoint(trip.events)} />
      )}

      {useRichForm ? (
        <>
          {(isOwn || isAdmin) && (
            <Card>
              <CarrierOwnOrderForm
                tripId={trip.id}
                orderId={trip.orderId}
                source={isOwnOrder ? "carrier_own" : "platform"}
                statusActions={
                  !isOwnOrder ? (
                    <TripDetailActions
                      trip={toTripActionProps(trip)}
                      vehicles={vehiclesForActions}
                      drivers={drivers}
                      role="carrier_owner"
                    />
                  ) : null
                }
                trucks={formTrucks}
                trailers={formTrailers}
                drivers={formDrivers}
                events={serializeForClient(trip.events)}
                initial={formInitial}
              />
            </Card>
          )}
        </>
      ) : (
        <>
          <TripDetailActions
            trip={toTripActionProps(trip)}
            vehicles={vehiclesForActions}
            drivers={drivers}
            role="carrier_owner"
          />

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Детали">
              <dl className="space-y-2 text-sm">
                <div>
                  <dt className="text-muted-foreground inline">Ставка: </dt>
                  <dd className="inline text-brand font-semibold">
                    {formatCurrency(Number(trip.revenue || trip.order.ratePrice))}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground inline">Погрузка: </dt>
                  <dd className="inline">{trip.order.pickupAddress}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground inline">Выгрузка: </dt>
                  <dd className="inline">{trip.order.dropoffAddress}</dd>
                </div>
              </dl>
            </Card>
            <Card title="Таймлайн">
              <TripTimeline events={trip.events} />
            </Card>
          </div>

          {canSeeFinance && <TripFinanceCard data={finance} />}
        </>
      )}
    </div>
  );
}
