"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select, Textarea } from "@/components/ui";
import { TRIP_STATUS_LABELS, DRIVER_NEXT_STATUS } from "@/lib/constants";

interface Props {
  trip: {
    id: string;
    status: string;
    carrierCompanyId: string | null;
    assignedVehicleId: string | null;
    assignedDriverId: string | null;
    issueFlag: boolean;
    order: { returnContainerRequired: boolean };
  };
  vehicles: Array<{ id: string; truckNumber: string; driver?: { fullName: string } | null }>;
  drivers: Array<{ id: string; fullName: string }>;
  role?: string;
}

export function TripDetailActions({ trip, vehicles, drivers, role = "dispatcher" }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [issueComment, setIssueComment] = useState("");
  const [vehicleId, setVehicleId] = useState(trip.assignedVehicleId || "");
  const [driverId, setDriverId] = useState(trip.assignedDriverId || "");

  async function apiCall(body: Record<string, unknown>) {
    setLoading(true);
    await fetch(`/api/trips/${trip.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    router.refresh();
    setLoading(false);
  }

  if (role === "carrier_owner") {
    const canAccept = (trip.status === "assigned" && !trip.carrierCompanyId) ||
      (trip.status === "assigned" && trip.carrierCompanyId);

    if (canAccept && trip.status !== "accepted") {
      return (
        <div className="flex gap-3 rounded-2xl border border-border bg-surface-elevated p-4">
          <Select
            label="Тягач"
            options={[{ value: "", label: "—" }, ...vehicles.map((v) => ({ value: v.id, label: v.truckNumber }))]}
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
          />
          <Select
            label="Водитель"
            options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
          />
          <Button onClick={() => apiCall({ action: "accept", assignedVehicleId: vehicleId, assignedDriverId: driverId })} disabled={loading}>
            Принять рейс
          </Button>
          <Button variant="secondary" onClick={() => apiCall({ action: "reject" })} disabled={loading}>
            Отказаться
          </Button>
        </div>
      );
    }

    const nextStatus = DRIVER_NEXT_STATUS[trip.status];
    if (nextStatus && trip.status !== "completed" && trip.status !== "issue") {
      return (
        <Button onClick={() => apiCall({ action: "advance_status", status: nextStatus })} disabled={loading} size="lg">
          → {TRIP_STATUS_LABELS[nextStatus]}
        </Button>
      );
    }
    return null;
  }

  if (role === "driver_light") {
    const nextStatus = DRIVER_NEXT_STATUS[trip.status];
    if (!nextStatus || trip.status === "completed") {
      return (
        <div className="rounded-2xl border border-border bg-surface-elevated px-6 py-4">
          <p className="text-muted-foreground">Рейс завершён</p>
        </div>
      );
    }
    return (
      <div className="rounded-2xl border border-border bg-surface-elevated p-4 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Button
            onClick={() => apiCall({ action: "advance_status" })}
            disabled={loading}
            size="lg"
            className="w-full"
          >
            {TRIP_STATUS_LABELS[nextStatus]}
          </Button>
          <Button
            variant="outline"
            onClick={() =>
              apiCall({
                action: "set_issue",
                issueFlag: true,
                issueComment: issueComment || "Проблема на маршруте",
              })
            }
            disabled={loading}
            size="lg"
            className="w-full border-red-300 text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
          >
            Сообщить о проблеме
          </Button>
        </div>
        <Textarea
          label="Комментарий к проблеме"
          placeholder="Опишите проблему на маршруте"
          value={issueComment}
          onChange={(e) => setIssueComment(e.target.value)}
        />
      </div>
    );
  }

  const nextStatus = DRIVER_NEXT_STATUS[trip.status];
  return (
    <div className="flex flex-wrap gap-3 rounded-2xl border border-border bg-surface-elevated p-4">
      {nextStatus && trip.status !== "completed" && (
        <Button onClick={() => apiCall({ action: "advance_status", status: nextStatus })} disabled={loading} size="sm">
          Следующий статус
        </Button>
      )}
      <Button
        variant={trip.issueFlag ? "secondary" : "danger"}
        onClick={() => apiCall({ action: "set_issue", issueFlag: !trip.issueFlag, issueComment })}
        disabled={loading}
        size="sm"
      >
        {trip.issueFlag ? "Снять флаг" : "Проблема"}
      </Button>
      <Button
        onClick={async () => {
          setLoading(true);
          await fetch("/api/backhaul", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ action: "generate", tripId: trip.id }),
          });
          router.refresh();
          setLoading(false);
        }}
        disabled={loading}
        size="sm"
        variant="outline"
      >
        Подобрать обратку
      </Button>
      {!trip.carrierCompanyId && (
        <>
          <Select
            label="ТС"
            options={[{ value: "", label: "—" }, ...vehicles.map((v) => ({ value: v.id, label: v.truckNumber }))]}
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
          />
          <Button
            onClick={() => apiCall({ assignedVehicleId: vehicleId, assignedDriverId: driverId })}
            disabled={loading}
            size="sm"
          >
            Обновить назначение
          </Button>
        </>
      )}
    </div>
  );
}
