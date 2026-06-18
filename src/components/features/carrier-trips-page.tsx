"use client";

import { useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Card, StatCard, Button } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { CarrierTripsTable, type CarrierTripRow } from "@/components/features/carrier-trips-table";
import {
  CARRIER_TRIP_GROUPS,
  countCarrierTripGroups,
  filterCarrierTrips,
  type CarrierTripGroupId,
} from "@/lib/carrier-trip-groups";
import { CarrierTripsFilters } from "@/components/features/carrier-trips-filters";
import { CARRIER_TRIP_JOURNALS, isCarrierOwnOrder, type CarrierTripJournalId } from "@/lib/order-options";
import { Activity, Wallet, CheckCircle, Plus } from "lucide-react";

export function CarrierTripsPage({ trips }: { trips: CarrierTripRow[] }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const activeJournal = (searchParams.get("journal") as CarrierTripJournalId) || "platform";
  const activeGroup = (searchParams.get("group") as CarrierTripGroupId) || "active";
  const searchQuery = searchParams.get("q") || "";

  const journalTrips = useMemo(
    () =>
      trips.filter((trip) =>
        activeJournal === "own" ? isCarrierOwnOrder(trip.order) : !isCarrierOwnOrder(trip.order)
      ),
    [trips, activeJournal]
  );

  const counts = useMemo(() => countCarrierTripGroups(journalTrips), [journalTrips]);
  const filtered = useMemo(() => {
    let list = filterCarrierTrips(journalTrips, activeGroup);
    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter((trip) =>
      [
        trip.order.orderNumber,
        trip.order.externalCustomerName,
        trip.order.pickupCity,
        trip.order.dropoffCity,
        trip.order.portCode,
        trip.order.customsAddress,
        trip.assignedDriver?.fullName,
        trip.assignedVehicle?.truckNumber,
        trip.assignedVehicle?.displayName,
        trip.assignedVehicle?.makeModel,
        trip.assignedVehicle?.assignedTrailer?.truckNumber,
        trip.assignedVehicle?.assignedTrailer?.trailerNumber,
        trip.dispatcher?.fullName,
        trip.status,
        trip.financeRecord?.paymentStatus,
        trip.invoices?.map((i) => i.status).join(" "),
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q))
    );
  }, [journalTrips, activeGroup, searchQuery]);

  function pushParams(updates: Record<string, string | null>) {
    const params = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value) params.set(key, value);
      else params.delete(key);
    }
    router.push(`/carrier/trips?${params}`);
  }

  function setJournal(journal: CarrierTripJournalId) {
    pushParams({ journal, group: "active", q: null });
  }

  function setGroup(group: CarrierTripGroupId) {
    pushParams({ group });
  }

  const statCards = [
    { id: "active" as const, title: CARRIER_TRIP_GROUPS.active.label, value: counts.active, icon: <Activity size={22} /> },
    { id: "awaiting_payment" as const, title: CARRIER_TRIP_GROUPS.awaiting_payment.label, value: counts.awaiting_payment, icon: <Wallet size={22} /> },
    { id: "archive" as const, title: CARRIER_TRIP_GROUPS.archive.label, value: counts.archive, icon: <CheckCircle size={22} /> },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Мои заявки</h1>
          <p className="text-muted-foreground">Журналы заявок перевозчика</p>
        </div>
        {activeJournal === "own" && (
          <Link href="/carrier/trips/own/new">
            <Button>
              <Plus size={16} className="mr-2" />
              Новая заявка
            </Button>
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {(Object.entries(CARRIER_TRIP_JOURNALS) as Array<[CarrierTripJournalId, { label: string }]>).map(
          ([id, journal]) => (
            <button
              key={id}
              type="button"
              onClick={() => setJournal(id)}
              className={`rounded-xl px-4 py-2 text-sm font-medium transition-colors ${
                activeJournal === id
                  ? "bg-brand text-white"
                  : "bg-surface-elevated border border-border text-muted-foreground hover:text-foreground"
              }`}
            >
              {journal.label}
            </button>
          )
        )}
      </div>

      <p className="text-sm text-muted-foreground">{CARRIER_TRIP_JOURNALS[activeJournal].description}</p>

      <div className="grid gap-3 sm:grid-cols-3">
        {statCards.map((card) => (
          <button key={card.id} type="button" onClick={() => setGroup(card.id)} className="text-left">
            <div className={activeGroup === card.id ? "rounded-2xl ring-2 ring-brand/40" : ""}>
              <StatCard title={card.title} value={card.value} icon={card.icon} />
            </div>
          </button>
        ))}
      </div>

      <Card>
        <CarrierTripsFilters
          initialQuery={searchQuery}
          onApply={(q) => pushParams({ q: q.trim() || null })}
          onReset={() => pushParams({ q: null })}
        />
      </Card>

      <TableCard
        tableId={activeJournal === "own" ? "carrier-own-trips" : "carrier-trips"}
        title={CARRIER_TRIP_GROUPS[activeGroup].label}
        defaultFontSize={12}
      >
        <p className="text-xs text-muted-foreground mb-3">{CARRIER_TRIP_GROUPS[activeGroup].description}</p>
        <CarrierTripsTable trips={filtered} journal={activeJournal} />
      </TableCard>
    </div>
  );
}
