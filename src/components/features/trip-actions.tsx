"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select, Textarea, Input } from "@/components/ui";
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
  vehicles: Array<{
    id: string;
    truckNumber: string;
    displayName?: string | null;
    operationBan?: boolean;
    operationBanProblem?: { id: string; number: string; title?: string } | null;
    driver?: { fullName: string } | null;
  }>;
  drivers: Array<{ id: string; fullName: string }>;
  role?: string;
  canOverride?: boolean;
}

export function TripDetailActions({ trip, vehicles, drivers, role = "dispatcher", canOverride = false }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [issueComment, setIssueComment] = useState("");
  const [vehicleId, setVehicleId] = useState(trip.assignedVehicleId || "");
  const [driverId, setDriverId] = useState(trip.assignedDriverId || "");
  const [expectedArrivalAt, setExpectedArrivalAt] = useState("");
  const [overrideBan, setOverrideBan] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [resourceReason, setResourceReason] = useState("");

  async function apiCall(body: Record<string, unknown>) {
    setLoading(true);
    const res = await fetch(`/api/trips/${trip.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось выполнить действие");
    }
    router.refresh();
    setLoading(false);
  }

  function cancelTrip() {
    const reason = prompt("Укажите причину отмены рейса:");
    if (reason === null) return;
    if (reason.trim().length < 5) {
      alert("Причина отмены должна содержать не менее 5 символов");
      return;
    }
    void apiCall({ action: "cancel", reason: reason.trim() });
  }

  if (role === "carrier_owner") {
    const canAccept = trip.status === "assigned" && Boolean(trip.carrierCompanyId);

    if (canAccept && trip.status !== "accepted") {
      const banned = vehicles.find((v) => v.id === vehicleId)?.operationBan
        ? vehicles.find((v) => v.id === vehicleId)
        : null;
      return (
        <div className="space-y-2 rounded-2xl border border-border bg-surface-elevated p-4">
          <div className="flex flex-wrap gap-3">
          <Select
            label="Тягач"
            options={[
              { value: "", label: "—" },
              ...vehicles.map((v) => ({
                value: v.id,
                label: v.operationBan
                  ? `${v.displayName || v.truckNumber} — запрет эксплуатации${v.operationBanProblem ? ` (${v.operationBanProblem.number})` : ""}`
                  : v.displayName || v.truckNumber,
              })),
            ]}
            value={vehicleId}
            onChange={(e) => setVehicleId(e.target.value)}
          />
          <Select
            label="Водитель"
            options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
          />
          <Input
            type="datetime-local"
            label="Ожидаемое прибытие (ETA)"
            value={expectedArrivalAt}
            onChange={(e) => setExpectedArrivalAt(e.target.value)}
          />
          <Button
            onClick={() =>
              apiCall({
                action: "accept",
                assignedVehicleId: vehicleId,
                assignedDriverId: driverId,
                expectedArrivalAt: expectedArrivalAt || null,
                overrideBan,
                overrideReason,
              })
            }
            disabled={
              loading ||
              (Boolean(vehicles.find((v) => v.id === vehicleId)?.operationBan) && !(overrideBan && overrideReason.trim()))
            }
          >
            Принять рейс
          </Button>
          <Button variant="secondary" onClick={() => apiCall({ action: "reject" })} disabled={loading}>
            Отказаться
          </Button>
          </div>
          {banned && (
            <div className="space-y-2 text-sm text-red-600">
              <p>
                Назначение невозможно: открыта критическая неисправность
                {banned.operationBanProblem ? (
                  <>
                    {" "}
                    №
                    <a className="font-semibold underline" href={`/carrier/fleet/maintenance?id=${banned.operationBanProblem.id}`}>
                      {banned.operationBanProblem.number}
                    </a>
                  </>
                ) : null}
                .
              </p>
              <label className="flex items-start gap-2 text-foreground">
                <input type="checkbox" checked={overrideBan} onChange={(e) => setOverrideBan(e.target.checked)} />
                <span>Разрешить назначение с аудитом (только владелец)</span>
              </label>
              {overrideBan && (
                <Input
                  value={overrideReason}
                  onChange={(e) => setOverrideReason(e.target.value)}
                  placeholder="Причина override"
                />
              )}
            </div>
          )}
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
    if (trip.status === "awaiting_documents") {
      return (
        <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-300/50 bg-amber-50 dark:bg-amber-500/10 px-4 py-3">
          <p className="text-sm text-amber-800 dark:text-amber-300">
            Груз доставлен. Загрузите закрывающие документы (ТТН, POD, фото) — после этого рейс перейдёт в оплату.
          </p>
          <Button onClick={() => apiCall({ action: "advance_status", status: "completed" })} disabled={loading} size="sm">
            Завершить рейс
          </Button>
        </div>
      );
    }
    return null;
  }

  if (role === "driver_light") {
    const nextStatus = DRIVER_NEXT_STATUS[trip.status];
    if (trip.status === "awaiting_documents") {
      return (
        <div className="rounded-2xl border border-amber-300/50 bg-amber-50 dark:bg-amber-500/10 px-6 py-4">
          <p className="text-amber-800 dark:text-amber-300 font-medium">Рейс выполнен</p>
          <p className="text-sm text-muted-foreground mt-1">Ожидаются закрывающие документы (ТТН, POD, фото) — рейс будет закрыт после их загрузки.</p>
        </div>
      );
    }
    if (!nextStatus || trip.status === "completed") {
      return (
        <div className="rounded-2xl border border-border bg-surface-elevated px-6 py-4">
          <p className="text-muted-foreground">
            {trip.status === "cancelled" ? "Рейс отменён" : "Рейс завершён"}
          </p>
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
            className="w-full py-5 text-base font-semibold sm:py-3 sm:text-base"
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
            className="w-full py-5 text-base sm:py-3 sm:text-base border-red-300 text-red-600 hover:bg-red-50 dark:border-red-500/40 dark:text-red-400 dark:hover:bg-red-500/10"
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
      {trip.status === "awaiting_documents" && (
        <Button onClick={() => apiCall({ action: "advance_status", status: "completed" })} disabled={loading} size="sm">
          Завершить рейс (документы приняты)
        </Button>
      )}
      {!["completed", "cancelled"].includes(trip.status) && (
        <Button onClick={cancelTrip} disabled={loading} size="sm" variant="danger">
          Отменить рейс
        </Button>
      )}
      <Textarea
        label="Комментарий к проблеме"
        placeholder="Кратко, что произошло"
        value={issueComment}
        onChange={(e) => setIssueComment(e.target.value)}
      />
      {trip.issueFlag ? (
        <Link
          href={`/dispatcher/problems?tripId=${trip.id}`}
          className="inline-flex items-center rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700 hover:bg-red-100"
        >
          Открыть проблему
        </Link>
      ) : (
        <Button
          variant="danger"
          onClick={() => apiCall({ action: "set_issue", issueFlag: true, issueComment: issueComment || "Проблема на рейсе" })}
          disabled={loading}
          size="sm"
        >
          Проблема
        </Button>
      )}
      <Button
        onClick={async () => {
          setLoading(true);
          try {
            const res = await fetch("/api/backhaul", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ action: "generate", tripId: trip.id }),
            });
            const data = await res.json();
            if (!res.ok) {
              alert(data.error || "Не удалось подобрать обратку");
            } else {
              const count = data?.count ?? (Array.isArray(data?.suggestions) ? data.suggestions.length : 0);
              alert(count > 0 ? `Найдено предложений обратной загрузки: ${count}` : "Подходящих обратных грузов не найдено");
            }
            router.refresh();
          } finally {
            setLoading(false);
          }
        }}
        disabled={loading}
        size="sm"
        variant="outline"
      >
        Подобрать обратку
      </Button>
      {trip.carrierCompanyId && canOverride && (
        <div className="w-full space-y-2 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
          <p className="text-xs text-muted-foreground">
            Принудительная смена ТС или водителя на рейсе перевозчика. Нужна причина, действие пишется в журнал.
          </p>
          <div className="flex flex-wrap gap-3">
            <Select
              label="ТС"
              options={[{ value: "", label: "—" }, ...vehicles.map((v) => ({ value: v.id, label: v.displayName || v.truckNumber }))]}
              value={vehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
            />
            <Select
              label="Водитель"
              options={[{ value: "", label: "—" }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
              value={driverId}
              onChange={(e) => setDriverId(e.target.value)}
            />
            <Input
              label="Причина override"
              value={resourceReason}
              onChange={(e) => setResourceReason(e.target.value)}
              placeholder="Не менее 5 символов"
            />
            <Button
              onClick={() =>
                apiCall({
                  assignedVehicleId: vehicleId || null,
                  assignedDriverId: driverId || null,
                  overrideReason: resourceReason,
                })
              }
              disabled={loading || resourceReason.trim().length < 5}
              size="sm"
            >
              Применить с аудитом
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
