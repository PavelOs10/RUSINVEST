import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Card, Badge } from "@/components/ui";
import { TripDetailActions } from "@/components/features/trip-actions";
import { GenerateInvoiceButton } from "@/components/features/generate-invoice-button";
import { TripTimeline } from "@/components/features/tables";
import { DocumentUpload, DocumentListItem } from "@/components/features/document-upload";
import { CarrierOwnOrderForm } from "@/components/features/carrier-own-order-form";
import { CarrierOwnTripPanel } from "@/components/features/carrier-own-trip-panel";
import { TRIP_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency } from "@/lib/utils";
import { serializeForClient, toTripActionProps } from "@/lib/serialize";
import Link from "next/link";

export default async function CarrierTripDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner", "admin"]);
  const { id } = await params;

  const trip = await prisma.trip.findUnique({
    where: { id },
    include: {
      order: true,
      carrierCompany: true,
      assignedDriver: true,
      assignedVehicle: {
        include: { assignedTrailer: { select: { truckNumber: true, trailerNumber: true } } },
      },
      events: { orderBy: { eventTime: "asc" }, include: { createdBy: { select: { fullName: true } } } },
      documents: { include: { uploadedBy: { select: { fullName: true } } } },
      financeRecord: true,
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

  const [vehicles, drivers] = await Promise.all([
    prisma.vehicle.findMany({ where: { companyId: trip.carrierCompanyId || session!.companyId } }),
    prisma.driver.findMany({ where: { companyId: trip.carrierCompanyId || session!.companyId } }),
  ]);

  const paymentStatus = trip.financeRecord?.paymentStatus || trip.invoices[0]?.status || "pending";

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          {isOwnOrder && (
            <Link href="/carrier/trips?journal=own" className="text-sm text-brand hover:underline">
              ← Другие заявки
            </Link>
          )}
          <h1 className="text-2xl font-bold">
            {isOwnOrder ? `Заявка ${trip.order.orderNumber}` : `Рейс ${trip.order.orderNumber}`}
          </h1>
          <p className="text-muted-foreground">
            {isOwnOrder
              ? `${trip.order.externalCustomerName || "Заказчик"} · ${trip.startCity} → ${trip.endCity}`
              : `${trip.startCity} → ${trip.endCity}`}
          </p>
        </div>
        <Badge status={trip.status} label={TRIP_STATUS_LABELS[trip.status]} />
      </div>

      {isOwnOrder ? (
        <>
          {(isOwn || isAdmin) && (
            <Card title="Данные заявки">
              <CarrierOwnOrderForm
                tripId={trip.id}
                vehicles={vehicles.map((v) => ({ id: v.id, label: v.displayName || v.truckNumber }))}
                drivers={drivers.map((d) => ({ id: d.id, label: d.fullName }))}
                initial={serializeForClient({
                  externalCustomerName: trip.order.externalCustomerName,
                  externalCustomerPhone: trip.order.externalCustomerPhone,
                  externalCustomerInn: trip.order.externalCustomerInn,
                  pickupCity: trip.order.pickupCity,
                  pickupAddress: trip.order.pickupAddress,
                  dropoffCity: trip.order.dropoffCity,
                  dropoffAddress: trip.order.dropoffAddress,
                  readyDate: trip.order.readyDate,
                  ratePrice: Number(trip.order.ratePrice),
                  paymentTerms: trip.order.paymentTerms,
                  cargoName: trip.order.cargoName,
                  assignedVehicleId: trip.assignedVehicleId,
                  assignedDriverId: trip.assignedDriverId,
                })}
              />
            </Card>
          )}

          {(isOwn || isAdmin) && (
            <TripDetailActions
              trip={toTripActionProps(trip)}
              vehicles={vehicles}
              drivers={drivers}
              role="carrier_owner"
            />
          )}

          {(isOwn || isAdmin) && <CarrierOwnTripPanel tripId={trip.id} paymentStatus={paymentStatus} />}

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
                {isAdmin && (
                  <div>
                    <dt className="text-muted-foreground inline">Перевозчик: </dt>
                    <dd className="inline">{trip.carrierCompany?.companyName || "—"}</dd>
                  </div>
                )}
              </dl>
            </Card>
            <Card title="Таймлайн">
              <TripTimeline events={trip.events} />
            </Card>
          </div>

          {(isOwn || isAdmin) && (
            <Card title="Счета и акты">
              <GenerateInvoiceButton tripId={trip.id} />
            </Card>
          )}

          {(isOwn || isAdmin) && (
            <Card title="Документы (ТТН и прочие)">
              <DocumentUpload entityType="trip" entityId={trip.id} tripId={trip.id} />
              <div className="mt-4 space-y-2">
                {trip.documents.map((d) => (
                  <DocumentListItem key={d.id} doc={serializeForClient(d)} />
                ))}
              </div>
            </Card>
          )}
        </>
      ) : (
        <>
          <TripDetailActions
            trip={toTripActionProps(trip)}
            vehicles={vehicles}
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

          {isOwn && (
            <Card title="Счета и акты">
              <GenerateInvoiceButton tripId={trip.id} />
            </Card>
          )}

          {isOwn && (
            <Card title="Документы">
              <DocumentUpload entityType="trip" entityId={trip.id} tripId={trip.id} />
              <div className="mt-4 space-y-2">
                {trip.documents.map((d) => (
                  <DocumentListItem key={d.id} doc={serializeForClient(d)} />
                ))}
              </div>
            </Card>
          )}
        </>
      )}
    </div>
  );
}
