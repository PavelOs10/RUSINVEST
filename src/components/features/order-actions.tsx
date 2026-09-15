"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select, Input } from "@/components/ui";
import { ORDER_STATUS_LABELS } from "@/lib/constants";
import {
  ORDER_DISPATCH_PRIORITY_LABELS,
  ORDER_DISPATCH_PRIORITIES,
  assignmentMethodLabel,
} from "@/lib/order-intake";

interface CarrierOption {
  id: string;
  companyName: string;
  fleetFit?: boolean;
  reason?: string;
}

interface AssignmentView {
  id: string;
  status: string;
  carrierCompanyId: string;
  confirmationMethod?: string | null;
  confirmationBasis?: string | null;
  proposedAt?: string | Date | null;
  confirmedAt?: string | Date | null;
  proposedBy?: { fullName: string } | null;
  confirmedBy?: { fullName: string } | null;
  carrierCompany?: { companyName: string } | null;
}

interface Props {
  order: {
    id: string;
    status: string;
    orderNumber: string;
    financialAdmission?: string;
    isPublic?: boolean;
    publicWeightVisible?: boolean;
    publicPayoutVisible?: boolean;
    publicExpiresAt?: string | Date | null;
    carrierPayout?: number | string | null;
    shipperCompanyId?: string;
    dispatchPriority?: string | null;
    trips: Array<{ id: string; carrierCompanyId: string | null }>;
    assignments?: AssignmentView[];
  };
  carriers: CarrierOption[];
  role: string;
}

export function OrderDetailActions({ order, carriers, role }: Props) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [carrierId, setCarrierId] = useState("");
  const [phoneBasis, setPhoneBasis] = useState("");
  const [priority, setPriority] = useState(order.dispatchPriority || "normal");
  const [publicWeightVisible, setPublicWeightVisible] = useState(order.publicWeightVisible !== false);
  const [publicPayoutVisible, setPublicPayoutVisible] = useState(Boolean(order.publicPayoutVisible));
  const [publicExpiresAt, setPublicExpiresAt] = useState(
    order.publicExpiresAt ? new Date(order.publicExpiresAt).toISOString().slice(0, 10) : ""
  );
  const [carrierPayout, setCarrierPayout] = useState(order.carrierPayout == null ? "" : String(order.carrierPayout));
  const [error, setError] = useState("");

  const confirmed = order.assignments?.find((a) => a.status === "confirmed");
  const proposed = order.assignments?.find((a) => a.status === "proposed");
  const hasTrip = order.trips.some((t) => t.carrierCompanyId);
  const financeBlocked = order.financialAdmission === "awaiting_decision" || order.status === "awaiting_financial_decision";
  const canAssign =
    ["verified", "published"].includes(order.status) &&
    order.financialAdmission !== "awaiting_decision" &&
    !confirmed &&
    !hasTrip &&
    !financeBlocked;

  const fitted = carriers.filter((c) => c.fleetFit);
  const rest = carriers.filter((c) => !c.fleetFit);

  async function updateStatus(status: string) {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(status === "published" ? { status, isPublic: true } : { status }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось обновить статус");
    router.refresh();
    setLoading(false);
  }

  async function updatePriority() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dispatchPriority: priority, changeReason: "Приоритет диспетчера" }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось сохранить приоритет");
    router.refresh();
    setLoading(false);
  }

  async function cancelOrder() {
    const reason = prompt("Укажите причину отмены заявки:");
    if (reason === null) return;
    if (reason.trim().length < 5) {
      setError("Причина отмены должна содержать не менее 5 символов");
      return;
    }
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "cancel", reason: reason.trim() }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось отменить заявку");
    router.refresh();
    setLoading(false);
  }

  async function updatePublication() {
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        publicWeightVisible,
        publicPayoutVisible,
        publicExpiresAt: publicExpiresAt || null,
        carrierPayout: carrierPayout === "" ? null : Number(carrierPayout),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось сохранить настройки публикации");
    router.refresh();
    setLoading(false);
  }

  async function assign(action: "propose" | "confirm_phone" | "confirm_platform") {
    if (!carrierId) return;
    if ((action === "confirm_phone" || action === "confirm_platform") && phoneBasis.trim().length < 8) {
      setError("Укажите основание подтверждения: кто подтвердил, когда и каким образом");
      return;
    }
    setLoading(true);
    setError("");
    const res = await fetch(`/api/orders/${order.id}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action,
        carrierCompanyId: carrierId,
        confirmationBasis: phoneBasis,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setError(data.error || "Не удалось выполнить назначение");
    router.refresh();
    setLoading(false);
  }

  if (role === "shipper" && ["draft", "new", "verified"].includes(order.status)) {
    return (
      <div className="flex flex-wrap gap-2">
        {order.status === "draft" && (
          <Button onClick={() => updateStatus("new")} disabled={loading}>
            Отправить заявку
          </Button>
        )}
        <Button onClick={cancelOrder} disabled={loading} variant="danger">
          Отменить заявку
        </Button>
        {error && <p className="w-full text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  if (role !== "dispatcher") return null;

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface-elevated p-4">
      <div className="flex flex-wrap items-end gap-3">
        {order.status === "new" && (
          <Button onClick={() => updateStatus("verified")} disabled={loading} size="sm">
            Подтвердить
          </Button>
        )}
        {order.status === "verified" && !financeBlocked && (
          <Button onClick={() => updateStatus("published")} disabled={loading} size="sm">
            Опубликовать в ленте
          </Button>
        )}
        {order.status === "published" && order.isPublic && (
          <Button
            onClick={async () => {
              setLoading(true);
              const res = await fetch(`/api/orders/${order.id}`, {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ isPublic: false }),
              });
              const data = await res.json().catch(() => ({}));
              if (!res.ok) setError(data.error || "Не удалось снять заявку с публикации");
              router.refresh();
              setLoading(false);
            }}
            disabled={loading}
            size="sm"
            variant="secondary"
          >
            Снять с публичной ленты
          </Button>
        )}
        {order.status === "published" && !order.isPublic && (
          <Button onClick={() => updateStatus("published")} disabled={loading} size="sm">
            Вернуть в публичную ленту
          </Button>
        )}
        {!["completed", "closed", "cancelled"].includes(order.status) && (
          <Button onClick={cancelOrder} disabled={loading} size="sm" variant="danger">
            Отменить заявку
          </Button>
        )}
        <Select
          label="Приоритет"
          options={ORDER_DISPATCH_PRIORITIES.map((value) => ({
            value,
            label: ORDER_DISPATCH_PRIORITY_LABELS[value],
          }))}
          value={priority}
          onChange={(e) => setPriority(e.target.value)}
        />
        <Button onClick={updatePriority} disabled={loading} size="sm" variant="secondary">
          Сохранить приоритет
        </Button>
        {canAssign && (
          <>
            <Select
              label="Перевозчик"
              options={[
                { value: "", label: "Выберите..." },
                ...fitted.map((c) => ({ value: c.id, label: `● ${c.companyName}` })),
                ...rest.map((c) => ({ value: c.id, label: c.companyName })),
              ]}
              value={carrierId}
              onChange={(e) => setCarrierId(e.target.value)}
            />
            <Button onClick={() => assign("propose")} disabled={loading || !carrierId} size="sm" variant="secondary">
              Предложить перевозчику
            </Button>
            <Button onClick={() => assign("confirm_platform")} disabled={loading || !carrierId} size="sm" variant="secondary">
              Зафиксировать в платформе
            </Button>
            <Button onClick={() => assign("confirm_phone")} disabled={loading || !carrierId} size="sm">
              Назначить по телефону
            </Button>
          </>
        )}
        <span className="text-sm text-muted-foreground ml-auto">
          Статус: {ORDER_STATUS_LABELS[order.status]}
          {order.financialAdmission === "awaiting_decision" ? " · ждёт финансовое решение" : ""}
          {proposed && !confirmed ? " · есть предложение перевозчику" : ""}
        </span>
      </div>
      {order.status === "published" && (
        <div className="grid gap-3 border-t border-border pt-3 md:grid-cols-4">
          <Input
            type="date"
            label="Публична до"
            value={publicExpiresAt}
            onChange={(event) => setPublicExpiresAt(event.target.value)}
          />
          <Input
            type="number"
            min="0"
            step="0.01"
            label="Выплата перевозчику"
            value={carrierPayout}
            onChange={(event) => setCarrierPayout(event.target.value)}
          />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={publicWeightVisible}
              onChange={(event) => setPublicWeightVisible(event.target.checked)}
            />
            Показывать вес
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={publicPayoutVisible}
              onChange={(event) => setPublicPayoutVisible(event.target.checked)}
            />
            Показывать выплату
          </label>
          <Button onClick={updatePublication} disabled={loading} size="sm" variant="secondary">
            Сохранить публичные параметры
          </Button>
        </div>
      )}
      {canAssign && fitted.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Подбор: {fitted.length} перевозчик(ов) с ТС под тип контейнера. Это не рейтинг и не SLA.
        </p>
      )}
      {canAssign && (
        <Input
          label="Основание подтверждения (телефон или платформа)"
          value={phoneBasis}
          onChange={(e) => setPhoneBasis(e.target.value)}
          placeholder="Например: Иванов И.И. подтвердил 10.09.2026 в 14:10, звонок с рабочего номера"
        />
      )}
      {confirmed && (
        <p className="text-sm text-muted-foreground">
          Назначение подтверждено: {assignmentMethodLabel(confirmed.confirmationMethod)}
          {confirmed.confirmedBy?.fullName ? ` · ${confirmed.confirmedBy.fullName}` : ""}
          {confirmed.confirmedAt ? ` · ${new Date(confirmed.confirmedAt).toLocaleString("ru-RU")}` : ""}
          {confirmed.confirmationBasis ? ` · ${confirmed.confirmationBasis}` : ""}
        </p>
      )}
      {proposed && !confirmed && (
        <p className="text-sm text-muted-foreground">
          Предложение без рейса
          {proposed.proposedBy?.fullName ? ` · ${proposed.proposedBy.fullName}` : ""}
          {proposed.proposedAt ? ` · ${new Date(proposed.proposedAt).toLocaleString("ru-RU")}` : ""}
        </p>
      )}
      {financeBlocked && (
        <p className="text-sm text-amber-700 dark:text-amber-300">
          Заявка не в рабочей очереди: недостаточно лимита постоплаты. До решения финансиста назначать нельзя.
          {order.shipperCompanyId ? (
            <>
              {" "}
              <a href={`/admin/shipper-terms/${order.shipperCompanyId}`} className="underline underline-offset-2">
                Условия заказчика
              </a>
            </>
          ) : null}
        </p>
      )}
      {error && <p className="text-sm text-red-600">{error}</p>}
    </div>
  );
}
