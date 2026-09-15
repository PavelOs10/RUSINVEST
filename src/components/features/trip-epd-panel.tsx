"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";
import { ROUTE_POINT_TYPE_OPTIONS } from "@/lib/carrier-own-order-options";
import {
  EPD_DOCUMENT_STATUS_LABELS,
  EPD_DOCUMENT_STATUS_TONES,
  EPD_PARTICIPANT_ROLES,
  formatDriverShortName,
  type EpdDocumentStatus,
} from "@/lib/epd-options";
import { RUSINVEST_EXPEDITOR } from "@/lib/transport-participants";
import {
  etrnLegalConsignor,
  etrnRulesetReadiness,
  parseEtrnParticipants,
  type EtrnParticipants,
} from "@/lib/etrn-ruleset";
import { formatDate, formatDateTime } from "@/lib/utils";

export type EpdPrefill = {
  orderNumber: string;
  organization: string;
  customerName: string;
  customerInn: string;
  driverName: string;
  driverPhone: string;
  driverInn?: string;
  driverLicense?: string;
  truckLabel: string;
  trailerLabel: string;
  truckVin?: string;
  trailerVin?: string;
  carrierInn?: string;
  participants?: EtrnParticipants | null;
  cargoName?: string;
  hasPickup?: boolean;
  hasDropoff?: boolean;
  routePoints: Array<{
    pointType: string;
    city?: string;
    address?: string;
    plannedDate?: string;
    timeFrom?: string;
    timeTo?: string;
    cargoName?: string;
    weightTons?: string;
    containerType?: string;
    containerNumber?: string;
  }>;
};

type KitRow = {
  value: string;
  label: string;
  description: string;
  status: EpdDocumentStatus;
  externalId?: string | null;
  mappingVersion?: string | null;
  versions?: Array<{ id: string; status: string; externalId?: string | null; createdAt: string }>;
  paperDocuments: Array<{
    id: string;
    documentType: string;
    title: string;
    documentNumber?: string | null;
    uploadedAt: string;
  }>;
};

type StoredEpd = {
  id: string;
  documentKind: string;
  status: string;
  mappingVersion: string;
  operatorName?: string | null;
  externalId?: string | null;
  createdAt: string;
  events: Array<{ id: string; action: string; message: string; actorName?: string | null; createdAt: string }>;
};

type EpdState = {
  operator: { operatorName: string; connected: boolean; missingEnv: string[] };
  focusConfigured: boolean;
  order?: {
    orderNumber: string;
    pickupCity: string;
    pickupAddress: string;
    dropoffCity: string;
    dropoffAddress: string;
    consigneeContact?: string | null;
  };
  carrier?: { name: string; inn: string; address: string };
  customer?: { name: string; inn: string; kpp: string; address: string };
  kit?: KitRow[];
  attorneys?: Array<{ id: string; title: string; documentNumber?: string | null; uploadedAt: string }>;
  history?: Array<{
    id: string;
    at: string;
    actor: string;
    action: string;
    comment?: string | null;
    documentType: string;
    documentTitle: string;
    externalId?: string | null;
  }>;
  documents?: StoredEpd[];
  readiness?: { ready: boolean; missing: string[]; scenario: string };
};

const ACTION_LABELS: Record<string, string> = {
  uploaded: "Загружен бумажный документ",
  replaced: "Файл заменён",
  sent_to_rusinvest: "Отправлен в РУСИНВЕСТ",
  approved: "Принят",
  rejected: "Отклонён",
  replacement_required: "Требуется замена",
  deleted: "Удалён",
  created: "Черновик создан у оператора",
  sent: "Отправлен оператору",
  signed: "Подписан",
  cancelled: "Аннулирован",
  corrected: "Корректировка",
  status: "Статус оператора",
  errors: "Ошибки оператора",
  exchange_error: "Ошибка обмена",
};

const POINT_TYPE_LABELS: Record<string, string> = Object.fromEntries(
  ROUTE_POINT_TYPE_OPTIONS.map((o) => [o.value, o.label])
);

const CONSIGNOR_POINT_TYPES = ["loading", "port_issue", "empty_pickup"];
const CONSIGNEE_POINT_TYPES = ["unloading", "port_drop", "empty_return"];

function StatusChip({ status }: { status: EpdDocumentStatus }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${EPD_DOCUMENT_STATUS_TONES[status]}`}
    >
      {EPD_DOCUMENT_STATUS_LABELS[status]}
    </span>
  );
}

function Field({ label, value, hint }: { label: string; value: string; hint?: string }) {
  const filled = Boolean(value && value !== "—");
  return (
    <div className="rounded-xl border border-border bg-surface-hover p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 text-sm ${filled ? "font-medium" : "text-amber-700"}`}>
        {filled ? value : "Не заполнено на вкладке «Основное»"}
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

export function TripEpdPanel({ tripId, prefill }: { tripId?: string; prefill: EpdPrefill }) {
  const [state, setState] = useState<EpdState | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [showMissing, setShowMissing] = useState(false);

  const load = useCallback(async () => {
    const url = tripId ? `/api/epd?tripId=${encodeURIComponent(tripId)}` : "/api/epd";
    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Не удалось получить состояние ЭПД");
      return;
    }
    setState(data);
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  const cargoPoint = useMemo(
    () => prefill.routePoints.find((p) => p.cargoName || p.weightTons),
    [prefill.routePoints]
  );
  const containerPoint = useMemo(
    () => prefill.routePoints.find((p) => p.containerNumber || p.containerType),
    [prefill.routePoints]
  );
  const consignorPoint = useMemo(
    () => prefill.routePoints.find((p) => CONSIGNOR_POINT_TYPES.includes(p.pointType)),
    [prefill.routePoints]
  );
  const consigneePoint = useMemo(
    () => prefill.routePoints.find((p) => CONSIGNEE_POINT_TYPES.includes(p.pointType)),
    [prefill.routePoints]
  );

  const operator = state?.operator;
  const connected = Boolean(operator?.connected);
  const missingEnv = operator?.missingEnv || [];
  const participants = useMemo(() => parseEtrnParticipants(prefill.participants), [prefill.participants]);
  const liveReady = useMemo(
    () =>
      etrnRulesetReadiness({
        participants,
        customerName: prefill.customerName,
        carrierName: prefill.organization || state?.carrier?.name,
        carrierInn: prefill.carrierInn || state?.carrier?.inn,
        driverName: prefill.driverName,
        driverInn: prefill.driverInn,
        driverLicense: prefill.driverLicense,
        truckLabel: prefill.truckLabel,
        truckVin: prefill.truckVin,
        trailerLabel: prefill.trailerLabel,
        trailerVin: prefill.trailerVin,
        cargoName: prefill.cargoName || cargoPoint?.cargoName,
        hasPickup: prefill.hasPickup ?? Boolean(consignorPoint),
        hasDropoff: prefill.hasDropoff ?? Boolean(consigneePoint),
      }),
    [participants, prefill, state, cargoPoint, consignorPoint, consigneePoint]
  );
  const missing = liveReady.missing.length ? liveReady.missing : state?.readiness?.missing || [];
  const ready = liveReady.ready;

  const partyRows = useMemo(() => {
    const address = (p?: EpdPrefill["routePoints"][number]) =>
      [p?.address, p?.city].filter(Boolean).join(", ");
    const customer = { name: prefill.customerName, inn: prefill.customerInn };
    const consignor = etrnLegalConsignor({ participants, customerName: prefill.customerName });
    const consignee = participants.consigneeSameAsCustomer ? customer : participants.consignee;
    const expeditor =
      participants.expeditorMode === "none"
        ? null
        : participants.expeditorMode === "other"
          ? participants.expeditor
          : RUSINVEST_EXPEDITOR;
    const rows: Array<{
      role: "consignor" | "carrier" | "consignee" | "forwarder";
      name: string;
      inn: string;
      source: string;
      place: string;
    }> = [
      {
        role: "consignor" as const,
        name: consignor.name,
        inn: consignor.inn,
        source: participants.consignorSameAsCustomer
          ? "Грузоотправитель совпадает с заказчиком платформы (выбрано в заявке)"
          : "Грузоотправитель из блока «Участники перевозки (ЭТрН)»",
        place: address(consignorPoint),
      },
      {
        role: "carrier" as const,
        name: prefill.organization || state?.carrier?.name || "",
        inn: prefill.carrierInn || state?.carrier?.inn || "",
        source: "Назначенный перевозчик / моя организация",
        place: "",
      },
      {
        role: "consignee" as const,
        name: consignee.name,
        inn: consignee.inn,
        source: participants.consigneeSameAsCustomer
          ? "Грузополучатель совпадает с заказчиком платформы (выбрано в заявке)"
          : "Грузополучатель из блока «Участники перевозки (ЭТрН)»",
        place: address(consigneePoint),
      },
    ];
    if (expeditor) {
      rows.push({
        role: "forwarder" as const,
        name: expeditor.name,
        inn: expeditor.inn || "",
        source:
          participants.expeditorMode === "rusinvest"
            ? "Выбран экспедитор РУСИНВЕСТ-ЛОГИСТИК"
            : "Иной экспедитор из заявки",
        place: "",
      });
    }
    return rows;
  }, [prefill, state, participants, consignorPoint, consigneePoint]);

  async function lookupRequisites(inn: string) {
    if (!tripId || !inn) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/epd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tripId, action: "lookup_requisites", inn }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Реквизиты не получены");
      const c = data.company as { companyName?: string; kpp?: string; address?: string };
      setNotice(
        `Контур.Фокус: ${[c.companyName, c.kpp ? `КПП ${c.kpp}` : "", c.address].filter(Boolean).join(" · ")}`
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка запроса реквизитов");
    } finally {
      setBusy(false);
    }
  }

  async function epdAction(action: string, extra: Record<string, unknown> = {}) {
    if (!tripId) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await fetch("/api/epd", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId,
          action,
          participants: partyRows.map((p) => ({ role: p.role, name: p.name, inn: p.inn })),
          driverName: prefill.driverName,
          vehicle: prefill.truckLabel,
          trailer: prefill.trailerLabel,
          cargo: cargoPoint?.cargoName || "",
          containerNumber: containerPoint?.containerNumber || "",
          points: prefill.routePoints.map((p) => ({
            role: p.pointType,
            address: [p.address, p.city].filter(Boolean).join(", "),
            plannedDate: p.plannedDate || "",
          })),
          ...extra,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const hints = Array.isArray(data.missing) ? `\n${data.missing.join("\n")}` : "";
        throw new Error((data.error || "Операция не выполнена") + hints);
      }
      setNotice(action === "create_draft" ? "Черновик передан оператору" : "Операция выполнена");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка обмена с оператором");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div
        className={`flex gap-3 rounded-2xl border p-4 ${
          connected ? "border-sky-300 bg-sky-50" : "border-amber-300 bg-amber-50"
        }`}
      >
        {connected ? (
          <Info size={18} className="mt-0.5 shrink-0 text-sky-700" />
        ) : (
          <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-700" />
        )}
        <div className="space-y-1 text-sm">
          <p className="font-semibold">
            {connected
              ? `Обмен ЭПД идёт через аккредитованного оператора ИС ЭПД — ${operator?.operatorName}`
              : "Оператор ИС ЭПД не подключён"}
          </p>
          <p className="text-muted-foreground">
            РУСИНВЕСТ не обращается в ГИС ЭПД напрямую: заявка, ЭТрН и экспедиторские документы уходят в
            государственную систему только через API оператора.
          </p>
          {!connected && (
            <p className="text-amber-800">
              Пока в окружении не заданы {missingEnv.join(" и ") || "ключи оператора"}, электронный обмен недоступен —
              документы оформляются на бумаге и загружаются во вкладку «Копии документов».
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface px-4 py-3">
        <div>
          <p className="text-sm font-semibold">Готовность ЭТрН</p>
          <p className="text-[11px] text-muted-foreground">По правилам 2026-09, не по числу карточек</p>
        </div>
        <button
          type="button"
          onClick={() => setShowMissing((v) => !v)}
          className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
            ready ? "border-emerald-200 bg-emerald-50 text-emerald-800" : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          {ready ? "🟢 Готова к формированию" : `🟠 Не хватает ${missing.length} данных`}
        </button>
      </div>
      {showMissing && !ready ? (
        <ul className="space-y-1 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-xs text-amber-900">
          {missing.map((hint) => (
            <li key={hint}>• {hint}</li>
          ))}
        </ul>
      ) : null}

      {!tripId && (
        <p className="text-xs text-muted-foreground">Сохраните заявку — тогда появится состояние документов ЭПД.</p>
      )}
      {error && <p className="whitespace-pre-line text-sm text-red-600">{error}</p>}
      {notice && <p className="text-sm text-emerald-700">{notice}</p>}

      <Card title="Данные из вкладки «Основное»">
        <p className="mb-3 text-xs text-muted-foreground">
          Всё подставляется автоматически из заявки — повторно вводить не нужно. Правки делаются на вкладке «Основное».
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="№ заявки" value={prefill.orderNumber || state?.order?.orderNumber || ""} />
          <Field
            label="Перевозчик (моя организация)"
            value={prefill.organization || state?.carrier?.name || ""}
            hint={state?.carrier?.inn || prefill.carrierInn ? `ИНН ${state?.carrier?.inn || prefill.carrierInn}` : undefined}
          />
          <Field
            label="Заказчик платформы"
            value={prefill.customerName}
            hint={prefill.customerInn ? `ИНН ${prefill.customerInn}` : undefined}
          />
          <Field
            label="Водитель"
            value={formatDriverShortName(prefill.driverName) || prefill.driverName}
            hint={[prefill.driverPhone, prefill.driverInn ? `ИНН ${prefill.driverInn}` : "", prefill.driverLicense ? `ВУ ${prefill.driverLicense}` : ""]
              .filter(Boolean)
              .join(" · ") || undefined}
          />
          <Field label="Тягач" value={prefill.truckLabel} hint={prefill.truckVin ? `VIN ${prefill.truckVin}` : undefined} />
          <Field label="Прицеп / полуприцеп" value={prefill.trailerLabel} hint={prefill.trailerVin ? `VIN ${prefill.trailerVin}` : undefined} />
          <Field label="Груз" value={cargoPoint?.cargoName || ""} hint={cargoPoint?.weightTons ? `${cargoPoint.weightTons} т` : undefined} />
          <Field
            label="Контейнер"
            value={containerPoint?.containerNumber || ""}
            hint={containerPoint?.containerType || undefined}
          />
          <Field
            label="Погрузка"
            value={[consignorPoint?.address, consignorPoint?.city].filter(Boolean).join(", ")}
            hint={consignorPoint?.plannedDate ? formatDate(consignorPoint.plannedDate) : undefined}
          />
          <Field
            label="Выгрузка"
            value={[consigneePoint?.address, consigneePoint?.city].filter(Boolean).join(", ")}
            hint={consigneePoint?.plannedDate ? formatDate(consigneePoint.plannedDate) : undefined}
          />
        </div>
        {prefill.routePoints.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-muted-foreground">
                  <th className="px-2 py-2">Точка маршрута</th>
                  <th className="px-2 py-2">Адрес</th>
                  <th className="px-2 py-2">Дата</th>
                  <th className="px-2 py-2">Время</th>
                </tr>
              </thead>
              <tbody>
                {prefill.routePoints.map((p, i) => (
                  <tr key={`${p.pointType}-${i}`} className="border-b border-border/60">
                    <td className="px-2 py-2">{POINT_TYPE_LABELS[p.pointType] || p.pointType}</td>
                    <td className="px-2 py-2">{[p.address, p.city].filter(Boolean).join(", ") || "—"}</td>
                    <td className="px-2 py-2 whitespace-nowrap">{p.plannedDate ? formatDate(p.plannedDate) : "—"}</td>
                    <td className="px-2 py-2 whitespace-nowrap">
                      {[p.timeFrom, p.timeTo].filter(Boolean).join(" – ") || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Комплект ЭПД">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-2 py-2">Документ</th>
                <th className="px-2 py-2">Статус</th>
                <th className="px-2 py-2">Оператор / ID</th>
                <th className="px-2 py-2">Бумажный аналог</th>
                <th className="px-2 py-2">Действия</th>
              </tr>
            </thead>
            <tbody>
              {(state?.kit || []).map((row) => (
                <tr key={row.value} className="border-b border-border/60 align-top">
                  <td className="px-2 py-2">
                    <div className="font-medium">{row.label}</div>
                    <div className="text-xs text-muted-foreground">{row.description}</div>
                  </td>
                  <td className="px-2 py-2">
                    <StatusChip status={row.status} />
                  </td>
                  <td className="px-2 py-2 text-xs">
                    {row.externalId ? (
                      <div>
                        <div className="font-medium">{row.externalId}</div>
                        {row.mappingVersion ? <div className="text-muted-foreground">маппинг {row.mappingVersion}</div> : null}
                        {row.versions && row.versions.length > 1 ? (
                          <div className="text-muted-foreground">версий: {row.versions.length}</div>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    {row.paperDocuments.length ? (
                      <ul className="space-y-1">
                        {row.paperDocuments.map((d) => (
                          <li key={d.id} className="text-xs">
                            {DOCUMENT_TYPE_LABELS[d.documentType] || d.documentType}
                            {d.documentNumber ? ` № ${d.documentNumber}` : ""} · {formatDate(d.uploadedAt)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </td>
                  <td className="px-2 py-2">
                    <div className="flex flex-col gap-1">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={!tripId || !connected || busy}
                        title={
                          connected
                            ? undefined
                            : `Оператор ИС ЭПД не подключён — нужен ${missingEnv.join(" и ") || "ключ оператора"}`
                        }
                        onClick={() => epdAction("create_draft", { documentKind: row.value })}
                      >
                        Создать черновик в Контур
                      </Button>
                      {row.status === "draft" && row.externalId ? (
                        <Button
                          type="button"
                          size="sm"
                          disabled={!tripId || !connected || busy || !ready}
                          onClick={() => epdAction("send", { documentKind: row.value, externalId: row.externalId })}
                        >
                          Отправить
                        </Button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
              {!state?.kit?.length && (
                <tr>
                  <td colSpan={5} className="px-2 py-4 text-muted-foreground">
                    {tripId ? "Загрузка…" : "Комплект появится после сохранения заявки"}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {!connected && (
          <p className="mt-3 text-xs text-muted-foreground">
            Кнопка станет активной после подключения оператора. Статусы «отправлен оператору», «ожидает подписи»,
            «подписан», «завершён», «аннулирован» и «ошибка обмена» приходят от оператора — вручную они не выставляются.
          </p>
        )}
      </Card>

      <Card title="Участники обмена">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="px-2 py-2">Роль</th>
                <th className="px-2 py-2">Организация</th>
                <th className="px-2 py-2">ИНН</th>
                <th className="px-2 py-2">Место</th>
                <th className="px-2 py-2">Подписал</th>
                <th className="px-2 py-2">Когда</th>
                <th className="px-2 py-2">МЧД</th>
              </tr>
            </thead>
            <tbody>
              {partyRows.map((p) => (
                <tr key={p.role} className="border-b border-border/60 align-top">
                  <td className="px-2 py-2 font-medium">
                    {EPD_PARTICIPANT_ROLES.find((r) => r.value === p.role)?.label || p.role}
                  </td>
                  <td className="px-2 py-2">
                    <div>{p.name || <span className="text-amber-700">Не заполнено</span>}</div>
                    <div className="text-[11px] text-muted-foreground">{p.source}</div>
                  </td>
                  <td className="px-2 py-2 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                      <span>{p.inn || "—"}</span>
                      {p.inn && state?.focusConfigured && (
                        <button
                          type="button"
                          className="text-xs text-brand hover:underline"
                          disabled={busy}
                          onClick={() => lookupRequisites(p.inn)}
                        >
                          Реквизиты
                        </button>
                      )}
                    </div>
                  </td>
                  <td className="px-2 py-2">{p.place || "—"}</td>
                  <td className="px-2 py-2 text-muted-foreground">—</td>
                  <td className="px-2 py-2 text-muted-foreground">—</td>
                  <td className="px-2 py-2">
                    {p.role === "carrier" && state?.attorneys?.length ? (
                      <ul className="space-y-1 text-xs">
                        {state.attorneys.map((a) => (
                          <li key={a.id}>
                            {a.documentNumber ? `№ ${a.documentNumber}` : a.title} · {formatDate(a.uploadedAt)}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-muted-foreground">Не зарегистрирована</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-muted-foreground">
          Подписи и машиночитаемые доверенности (МЧД) регистрируются у оператора ИС ЭПД. Пока обмен не подключён, в
          колонках «Подписал» и «Когда» данных нет — в МЧД показаны доверенности, загруженные в копии документов.
          {state?.focusConfigured
            ? " Реквизиты участников подтягиваются из Контур.Фокус по ИНН."
            : " Реквизиты по ИНН недоступны: не настроен KONTUR_FOCUS_API_KEY."}
        </p>
      </Card>

      <Card title="История действий">
        {state?.history?.length ? (
          <ul className="space-y-2 text-sm">
            {state.history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-2 border-b border-border/60 pb-2">
                <span className="whitespace-nowrap text-muted-foreground">{formatDateTime(h.at)}</span>
                <span>{h.actor}</span>
                <span className="text-muted-foreground">·</span>
                <span>{ACTION_LABELS[h.action] || h.action}</span>
                <span className="text-muted-foreground">
                  · {DOCUMENT_TYPE_LABELS[h.documentType] || h.documentType}
                  {h.externalId ? ` · ${h.externalId}` : ""}
                  {h.comment ? ` — ${h.comment}` : ""}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            Действий пока нет. Здесь отражаются операции с перевозочными документами по этой заявке — загрузка бумажных
            копий, замена файлов, отправка контрагенту, а после подключения оператора и события обмена ЭПД.
          </p>
        )}
      </Card>
    </div>
  );
}
