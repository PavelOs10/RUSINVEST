"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { Button, Input, Select, Textarea, Card } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { CityAutocomplete } from "@/components/ui/city-autocomplete";
import { AddressAutocomplete } from "@/components/ui/address-autocomplete";
import { RateCalculatorInput } from "@/components/ui/rate-calculator-input";
import {
  NOVOROSSIYSK_PORTS,
  PORT_SELECT_OPTIONS,
  getOrderRouteCities,
  CONTAINER_TYPES_DETAILED,
  LINE_SELECT_OPTIONS,
  VAT_MODE_OPTIONS,
  CUSTOMS_REGIME_OPTIONS,
  PACKAGING_OPTIONS,
  RATE_UNIT_OPTIONS,
  READY_DATE_PLUS_DAYS_OPTIONS,
  ORDER_REQUIRED_DOC_OPTIONS,
  PAYMENT_TERMS_OPTIONS,
  AVERAGE_VEHICLE_CAPACITY_TONS,
  mapDetailedContainerToLegacy,
  estimateTotalWeight,
  estimateVehiclesNeeded,
  CONTAINER_CARRY_MODES,
  is20ftContainer,
  getContainerLabel,
  DIRECTION_TAB_STYLES,
  type PortCode,
} from "@/lib/order-options";
import { maskPhoneInput, isValidContainerNumber, normalizeContainerNumber, maskContainerNumbersInput } from "@/lib/formatters";
import { Info, MapPin, Package, Wallet, FileCheck2 } from "lucide-react";

/** "2026-07-13" + 5 дней -> "2026-07-18" (пустая строка при некорректной дате) */
function addDaysIso(iso: string, days: number): string {
  if (!iso) return "";
  const d = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Заголовок раздела формы в едином фирменном стиле (1С-подобная разбивка на блоки). */
function SectionHeading({ icon, title, hint }: { icon: React.ReactNode; title: string; hint?: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand/10 text-brand">{icon}</span>
      <span className="font-semibold text-foreground">{title}</span>
      {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
    </div>
  );
}

type Direction = "import_route" | "export_backhaul";

const DIRECTION_TABS = [
  { id: "import_route" as const, label: "Импорт" },
  { id: "export_backhaul" as const, label: "Экспорт / Обратный груз" },
];

function emptyOrderForm() {
  return {
    portCode: "NUTEP" as PortCode,
    pickupCity: NOVOROSSIYSK_PORTS.NUTEP.city as string,
    pickupAddress: NOVOROSSIYSK_PORTS.NUTEP.address as string,
    pickupPointName: NOVOROSSIYSK_PORTS.NUTEP.label as string,
    dropoffCity: "",
    dropoffAddress: "",
    dropoffPointName: "",
    dropoffContactName: "",
    dropoffContactPhone: "",
    cargoName: "",
    cargoType: "",
    customsRegime: "GTD",
    customsAddress: "",
    shippingLine: "Адмирал",
    terminal: "",
    containerTypeDetailed: "40DC",
    extraContainerTypes: [] as string[],
    containerNumbersText: "",
    cargoWeightFrom: "",
    cargoWeightTo: "",
    rateUnit: "total",
    containerCount: 1,
    readyDate: new Date().toISOString().split("T")[0],
    readyDatePlusDays: "0",
    deliveryDate: "",
    ratePrice: "",
    vatMode: "no_vat",
    acceptedVatModes: ["no_vat"] as string[],
    paymentTerms: "defer_14",
    specialRequirements: "",
    packaging: "Палетный груз",
    returnContainerRequired: true,
    adrClassInput: "",
    containerCarryMode: "",
    pickupContact: "",
    deliveryTime: "",
    exportPortCode: "NUTEP" as PortCode,
  };
}

function plusDaysFromWindow(readyDate: unknown, windowTo: unknown): string {
  if (!readyDate || !windowTo) return "0";
  const from = new Date(`${String(readyDate).slice(0, 10)}T00:00:00`);
  const to = new Date(`${String(windowTo).slice(0, 10)}T00:00:00`);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) return "0";
  const days = Math.round((to.getTime() - from.getTime()) / 86_400_000);
  if (days < 0 || days > 30) return "0";
  return String(days);
}

function directionFromOrder(prev?: Record<string, unknown> | null): Direction {
  return prev?.orderDirection === "export_backhaul" ? "export_backhaul" : "import_route";
}

function requiredDocsFromOrder(prev?: Record<string, unknown> | null): string[] {
  return Array.isArray(prev?.requiredDocumentTypes) ? prev.requiredDocumentTypes.map(String) : [];
}

function formFromOrder(prev?: Record<string, unknown> | null) {
  const base = emptyOrderForm();
  if (!prev) return base;
  const weightKg = Number(prev.cargoWeight) || 0;
  const weightMinKg = Number(prev.cargoWeightMin) || 0;
  const numbers = Array.isArray(prev.containerNumbers) ? prev.containerNumbers.map(String) : [];
  const detailed = String(prev.containerTypeDetailed || base.containerTypeDetailed);
  const extra = Array.isArray(prev.containerTypesList)
    ? prev.containerTypesList.map(String).filter((t) => t && t !== detailed)
    : [];
  const port = ((prev.portCode as PortCode) || base.portCode) as PortCode;
  return {
    ...base,
    portCode: port,
    exportPortCode: port,
    pickupCity: String(prev.pickupCity || base.pickupCity),
    pickupAddress: String(prev.pickupAddress || base.pickupAddress),
    pickupPointName: String(prev.pickupPointName || base.pickupPointName),
    dropoffCity: String(prev.dropoffCity || ""),
    dropoffAddress: String(prev.dropoffAddress || ""),
    dropoffPointName: String(prev.dropoffPointName || ""),
    dropoffContactName: String(prev.dropoffContactName || ""),
    dropoffContactPhone: prev.dropoffContact ? maskPhoneInput(String(prev.dropoffContact)) : "",
    cargoName: String(prev.cargoName || ""),
    cargoType: String(prev.cargoType || ""),
    customsRegime: String(prev.customsRegime || base.customsRegime),
    customsAddress: String(prev.customsAddress || ""),
    shippingLine: String(prev.shippingLine || base.shippingLine),
    terminal: String(prev.terminal || ""),
    containerTypeDetailed: detailed,
    extraContainerTypes: extra,
    containerNumbersText: numbers.join(", "),
    cargoWeightFrom: weightMinKg ? String(weightMinKg / 1000) : "",
    cargoWeightTo: weightKg ? String(weightKg / 1000) : "",
    packaging: String(prev.packaging || base.packaging),
    vatMode: String(prev.vatMode || base.vatMode),
    acceptedVatModes:
      Array.isArray(prev.acceptedVatModes) && prev.acceptedVatModes.length
        ? prev.acceptedVatModes.map(String)
        : base.acceptedVatModes,
    paymentTerms: String(prev.paymentTerms || base.paymentTerms),
    rateUnit: String(prev.rateUnit || base.rateUnit),
    ratePrice: prev.ratePrice != null && prev.ratePrice !== "" ? String(prev.ratePrice) : "",
    specialRequirements: String(prev.specialRequirements || ""),
    pickupContact: prev.pickupContact ? maskPhoneInput(String(prev.pickupContact)) : "",
    readyDate: prev.readyDate ? String(prev.readyDate).slice(0, 10) : base.readyDate,
    readyDatePlusDays: plusDaysFromWindow(prev.readyDate, prev.pickupTimeWindowTo),
    deliveryDate: prev.deliveryDate ? String(prev.deliveryDate).slice(0, 10) : "",
    deliveryTime: String(prev.deliveryTime || ""),
    containerCarryMode: String(prev.containerCarryMode || ""),
    returnContainerRequired:
      typeof prev.returnContainerRequired === "boolean" ? prev.returnContainerRequired : base.returnContainerRequired,
    adrClassInput: Array.isArray(prev.adrClasses) ? prev.adrClasses.join(", ") : "",
    containerCount: 1,
  };
}

function WeightRangeFields({
  from,
  to,
  onFrom,
  onTo,
  vehicleWeights,
  onVehicleWeightsChange,
  onAutoSplit,
}: {
  from: string;
  to: string;
  onFrom: (v: string) => void;
  onTo: (v: string) => void;
  vehicleWeights: string[];
  onVehicleWeightsChange: (weights: string[]) => void;
  onAutoSplit: () => void;
}) {
  const total = Number(to) || 0;
  const assigned = vehicleWeights.reduce((s, w) => s + (Number(w) || 0), 0);
  const remaining = Math.max(0, Math.round((total - assigned) * 100) / 100);
  const showSplit = total > AVERAGE_VEHICLE_CAPACITY_TONS;

  return (
    <div className="space-y-3 sm:col-span-2 lg:col-span-3">
      <div className="space-y-1.5">
        <span className="text-sm font-medium text-foreground/80">Вес, т *</span>
        <div className="grid grid-cols-2 gap-2 max-w-sm">
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="ОТ"
            value={from}
            onChange={(e) => onFrom(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
          <input
            type="number"
            step="0.1"
            min="0"
            placeholder="ДО"
            required
            value={to}
            onChange={(e) => onTo(e.target.value)}
            className="w-full rounded-xl border border-border bg-surface px-2 py-2 text-xs placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
          />
        </div>
        <p className="text-[11px] text-muted-foreground">
          Общий вес партии. При авторазбивке вес каждой машины вычитается из остатка.
        </p>
      </div>

      {showSplit && (
        <div className="rounded-xl border border-border bg-surface-hover/40 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              Авторазбивка на машины · остаток{" "}
              <span className={remaining > 0.05 ? "text-amber-600" : "text-emerald-600"}>
                {remaining.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} т
              </span>
            </p>
            <Button type="button" size="sm" variant="secondary" onClick={onAutoSplit}>
              Разбить по ~{AVERAGE_VEHICLE_CAPACITY_TONS} т
            </Button>
          </div>
          <div className="space-y-2">
            {vehicleWeights.map((w, i) => (
              <div key={`veh-${i}`} className="flex items-center gap-2">
                <span className="w-20 text-xs text-muted-foreground">Машина {i + 1}</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  value={w}
                  onChange={(e) => {
                    const next = [...vehicleWeights];
                    next[i] = e.target.value;
                    onVehicleWeightsChange(next);
                  }}
                  className="w-28 rounded-xl border border-border bg-surface px-2 py-1.5 text-sm focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                />
                <span className="text-xs text-muted-foreground">т</span>
                <button
                  type="button"
                  className="text-xs text-muted-foreground hover:text-red-500"
                  onClick={() => onVehicleWeightsChange(vehicleWeights.filter((_, j) => j !== i))}
                >
                  Убрать
                </button>
              </div>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() =>
              onVehicleWeightsChange([
                ...vehicleWeights,
                String(remaining > 0.05 ? Math.min(AVERAGE_VEHICLE_CAPACITY_TONS, remaining) : AVERAGE_VEHICLE_CAPACITY_TONS),
              ])
            }
          >
            + Машина
          </Button>
        </div>
      )}
    </div>
  );
}

type CreatedOrder = {
  id: string;
  orderNumber: string;
  containerTypeDetailed?: string | null;
  cargoWeight?: number | null;
  pickupCity: string;
  dropoffCity: string;
  status?: string;
  financialAdmission?: string;
};

export function NewOrderForm({
  basePath = "/shipper",
  onCancel,
  onCreated,
  shipperOptions,
  repeatFromId,
  editOrderId,
  initialPayload,
}: {
  basePath?: string;
  /** Если передан — форма считается встроенной в модальное окно (без заголовка страницы). */
  onCancel?: () => void;
  /** Вызывается сразу после успешного создания заявок — удобно обновить список за модалкой. */
  onCreated?: (orders: CreatedOrder[]) => void;
  /** Ручное создание РУСИНВЕСТ: выбор заказчика. */
  shipperOptions?: Array<{ id: string; companyName: string }>;
  repeatFromId?: string | null;
  editOrderId?: string | null;
  initialPayload?: Record<string, unknown> | null;
}) {
  const embedded = Boolean(onCancel);
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [createdCount, setCreatedCount] = useState(0);
  const [createdSummary, setCreatedSummary] = useState<CreatedOrder[] | null>(null);
  const [shipperCompanyId, setShipperCompanyId] = useState(shipperOptions?.[0]?.id || "");
  const [direction, setDirection] = useState<Direction>(() => directionFromOrder(initialPayload));
  const [form, setForm] = useState(() => formFromOrder(initialPayload));
  const [requiredDocs, setRequiredDocs] = useState<string[]>(() => requiredDocsFromOrder(initialPayload));
  const [vehicleWeights, setVehicleWeights] = useState<string[]>([]);

  // Дата окончания «окна» погрузки — считается от даты погрузки + N дней (Select, а не отдельная
  // дата), чтобы «+ дней» реально выбиралось и не расходилось с полем в фильтрах поиска.
  const readyDateTo = useMemo(
    () => addDaysIso(form.readyDate, Number(form.readyDatePlusDays) || 0),
    [form.readyDate, form.readyDatePlusDays]
  );

  const vehiclesHint = useMemo(() => {
    const tons = form.cargoWeightTo ? Number(form.cargoWeightTo) : null;
    const n = estimateVehiclesNeeded(tons);
    if (!n || n <= 1) return null;
    return `≈ ${n} машин при весе ${tons?.toLocaleString("ru-RU")} т (ёмкость ~22 т/машина)`;
  }, [form.cargoWeightTo]);

  const [distanceKm, setDistanceKm] = useState<number | null>(null);
  useEffect(() => {
    const { from, to } = getOrderRouteCities({
      pickupCity: form.pickupCity,
      dropoffCity: form.dropoffCity,
      portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
      orderDirection: direction,
    });
    if (!from || !to) {
      queueMicrotask(() => setDistanceKm(null));
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/route-preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ points: [{ city: from }, { city: to }] }),
          signal: controller.signal,
        });
        const data = await response.json();
        setDistanceKm(response.ok && Number(data.distanceKm) > 0 ? Number(data.distanceKm) : null);
      } catch {
        if (!controller.signal.aborted) setDistanceKm(null);
      }
    }, 500);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [form.pickupCity, form.dropoffCity, form.portCode, form.exportPortCode, direction]);

  async function suggestContact(address: string, city: string, field: "pickupContact" | "dropoffContactPhone") {
    if (!address.trim()) return;
    const res = await fetch(
      `/api/orders/contact-history?address=${encodeURIComponent(address)}&city=${encodeURIComponent(city)}`
    );
    const data = await res.json();
    if (data.contact) update(field, data.contact);
  }
  // Вводится и отображается в тоннах, в БД (кг) хранится и считается тара для совместимости
  // с остальными расчётами (getContainerTareKg и т.п. работают в кг).
  const cargoWeightToNum = form.cargoWeightTo ? Number(form.cargoWeightTo) : null;
  const cargoWeightToKg = cargoWeightToNum != null ? cargoWeightToNum * 1000 : null;
  const tareWeightKg = useMemo(
    () => estimateTotalWeight(cargoWeightToKg, form.containerTypeDetailed),
    [cargoWeightToKg, form.containerTypeDetailed]
  );
  const tareWeightTons = tareWeightKg != null ? tareWeightKg / 1000 : null;

  function update(field: string, value: string | number | boolean) {
    setForm((f) => ({ ...f, [field]: value }));
  }

  const [copyBusy, setCopyBusy] = useState(false);
  const [templates, setTemplates] = useState<Array<{ id: string; name: string; payload: Record<string, unknown> }>>([]);
  const isShipperCabinet = !shipperOptions?.length && basePath.startsWith("/shipper");
  const creditHref = basePath.startsWith("/dispatcher") || basePath.startsWith("/admin")
    ? "/admin/shipper-terms"
    : `${basePath}/credit`;

  function applyOrderSeed(prev: Record<string, unknown>) {
    setDirection(directionFromOrder(prev));
    setForm(formFromOrder(prev));
    setRequiredDocs(requiredDocsFromOrder(prev));
  }

  useEffect(() => {
    if (!isShipperCabinet) return;
    fetch("/api/order-templates")
      .then((r) => r.json())
      .then((d) => setTemplates(Array.isArray(d.items) ? d.items : []))
      .catch(() => setTemplates([]));
  }, [isShipperCabinet]);

  useEffect(() => {
    if (initialPayload) applyOrderSeed(initialPayload);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPayload]);

  useEffect(() => {
    if (!editOrderId || initialPayload) return;
    setCopyBusy(true);
    fetch(`/api/orders/${editOrderId}`)
      .then((r) => r.json())
      .then((data) => {
        if (!data?.id) throw new Error("not found");
        const assigned = Array.isArray(data.assignments)
          ? data.assignments.some((a: { status?: string }) => a.status === "confirmed")
          : false;
        if (assigned || (Array.isArray(data.trips) && data.trips.length)) {
          alert("После назначения заявку не редактируют");
          router.push(`${basePath}/orders/${editOrderId}`);
          return;
        }
        applyOrderSeed(data);
      })
      .catch(() => alert("Не удалось открыть заявку для правки"))
      .finally(() => setCopyBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editOrderId, initialPayload]);

  useEffect(() => {
    if (!repeatFromId || editOrderId || initialPayload) return;
    setCopyBusy(true);
    fetch(`/api/orders/${repeatFromId}`)
      .then((r) => r.json())
      .then((data) => {
        if (data?.id) applyOrderSeed(data);
      })
      .catch(() => alert("Не удалось повторить заявку"))
      .finally(() => setCopyBusy(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [repeatFromId, editOrderId, initialPayload]);

  useEffect(() => {
    if (!isShipperCabinet || repeatFromId || editOrderId || initialPayload) return;
    fetch("/api/companies/me")
      .then((r) => r.json())
      .then((c) => {
        setForm((f) => ({
          ...f,
          specialRequirements: f.specialRequirements || c.standardRequirements || "",
          pickupContact: f.pickupContact || c.phone || "",
        }));
      })
      .catch(() => null);
  }, [isShipperCabinet, repeatFromId, editOrderId, initialPayload]);

  async function copyFromPrevious() {
    setCopyBusy(true);
    try {
      const res = await fetch("/api/orders");
      const data = await res.json();
      const list = Array.isArray(data) ? data : data.orders || [];
      const prev = list[0];
      if (!prev) {
        alert("Предыдущих заявок не найдено");
        return;
      }
      applyOrderSeed(prev);
    } catch {
      alert("Не удалось загрузить предыдущую заявку");
    } finally {
      setCopyBusy(false);
    }
  }

  async function saveAsTemplate() {
    const name = prompt("Название шаблона");
    if (!name?.trim()) return;
    const res = await fetch("/api/order-templates", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim(), payload: buildPayload() }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Не удалось сохранить шаблон");
      return;
    }
    setTemplates((rows) => [data, ...rows]);
    alert("Шаблон сохранён");
  }

  // 6.9 Заполнить из предыдущей заявки

  function onImportPortChange(code: string) {
    const port = NOVOROSSIYSK_PORTS[code as PortCode];
    if (!port) return;
    setForm((f) => ({
      ...f,
      portCode: code as PortCode,
      pickupCity: port.city,
      pickupAddress: port.address,
      pickupPointName: port.label,
    }));
  }

  function onExportPortChange(code: string) {
    const port = NOVOROSSIYSK_PORTS[code as PortCode];
    if (!port) return;
    setForm((f) => ({
      ...f,
      exportPortCode: code as PortCode,
      dropoffCity: port.city,
      dropoffAddress: port.address,
      dropoffPointName: port.label,
    }));
  }

  function buildPayload() {
    const adrClass = form.adrClassInput ? Number(form.adrClassInput) : null;
    // Заказчик вводит тонны — в API/БД передаём килограммы (cargoWeight хранится в кг).
    const cargoWeightMin = form.cargoWeightFrom ? Number(form.cargoWeightFrom) * 1000 : null;
    const splitKg = vehicleWeights
      .map((w) => Number(w))
      .filter((w) => w > 0)
      .map((w) => w * 1000);
    const cargoWeight = form.cargoWeightTo ? Number(form.cargoWeightTo) * 1000 : null;
    const createCount = splitKg.length > 1 ? splitKg.length : Number(form.containerCount);

    return {
      orderDirection: direction,
      portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
      pickupType: direction === "import_route" ? "port" : "warehouse",
      pickupPointName: form.pickupPointName,
      pickupAddress: form.pickupAddress,
      pickupCity: form.pickupCity,
      dropoffPointName: form.dropoffPointName || form.dropoffCity,
      dropoffAddress: form.dropoffAddress,
      dropoffCity: form.dropoffCity,
      dropoffContactName: direction === "import_route" ? (form.dropoffContactName || null) : null,
      dropoffContact: direction === "import_route" ? (form.dropoffContactPhone || null) : null,
      acceptedVatModes: form.acceptedVatModes.length ? form.acceptedVatModes : [form.vatMode],
      pickupContact: direction === "export_backhaul" ? (form.pickupContact || null) : null,
      cargoName: form.cargoName,
      cargoType: form.cargoType || "контейнер",
      customsRegime: form.customsRegime,
      customsAddress: form.customsRegime === "TT" ? form.customsAddress : null,
      shippingLine: form.shippingLine,
      terminal: form.terminal || null,
      containerTypeDetailed: form.containerTypeDetailed,
      containerTypesList: [form.containerTypeDetailed, ...form.extraContainerTypes].filter(
        (v, i, arr) => v && arr.indexOf(v) === i
      ),
      containerNumbers: form.containerNumbersText
        .split(/[\s,;]+/)
        .map((s) => normalizeContainerNumber(s))
        .filter(Boolean),
      containerType: mapDetailedContainerToLegacy(form.containerTypeDetailed),
      createCount,
      cargoWeight: splitKg.length === 1 ? splitKg[0] : cargoWeight,
      cargoWeights: splitKg.length > 1 ? splitKg : undefined,
      cargoWeightMin,
      totalWeightEstimate: tareWeightKg,
      readyDate: form.readyDate,
      pickupTimeWindowTo: readyDateTo || null,
      deliveryDate: form.deliveryDate || null,
      deliveryTime: form.deliveryTime || null,
      ratePrice: Number(form.ratePrice),
      rateUnit: form.rateUnit,
      vatMode: form.vatMode,
      paymentTerms: form.paymentTerms,
      specialRequirements: [
        form.specialRequirements.trim(),
        requiredDocs.length
          ? `Требуемые документы: ${requiredDocs
              .map((v) => ORDER_REQUIRED_DOC_OPTIONS.find((d) => d.value === v)?.label || v)
              .join(", ")}`
          : "",
      ]
        .filter(Boolean)
        .join(". "),
      packaging: form.packaging,
      returnContainerRequired: form.returnContainerRequired,
      isDangerousCargo: adrClass != null && adrClass >= 1 && adrClass <= 9,
      adrClasses: adrClass != null && adrClass >= 1 && adrClass <= 9 ? [adrClass] : [],
      containerCarryMode: is20ftContainer(form.containerTypeDetailed) ? (form.containerCarryMode || null) : null,
      status: shipperOptions?.length ? "published" : "new",
      ...(shipperOptions?.length ? { shipperCompanyId } : {}),
    };
  }

  function autoSplitByVehicles() {
    const total = Number(form.cargoWeightTo) || 0;
    if (total <= 0) return;
    const n = Math.max(1, Math.ceil(total / AVERAGE_VEHICLE_CAPACITY_TONS));
    const base = Math.floor((total / n) * 100) / 100;
    const weights: string[] = [];
    let left = total;
    for (let i = 0; i < n; i++) {
      const w = i === n - 1 ? Math.round(left * 100) / 100 : base;
      weights.push(String(w));
      left = Math.round((left - w) * 100) / 100;
    }
    setVehicleWeights(weights);
    setForm((f) => ({ ...f, containerCount: n }));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (shipperOptions?.length && !shipperCompanyId) {
      alert("Выберите заказчика");
      return;
    }
    if (form.customsRegime === "TT" && !form.customsAddress.trim()) {
      alert("Укажите адрес таможни для режима ТТ");
      return;
    }
    if (!form.cargoWeightTo || Number(form.cargoWeightTo) <= 0) {
      alert("Укажите вес груза — поле «Вес» обязательно и должно быть больше нуля");
      return;
    }
    if (form.cargoWeightFrom && form.cargoWeightTo && Number(form.cargoWeightFrom) > Number(form.cargoWeightTo)) {
      alert("Вес «от» не может быть больше веса «до»");
      return;
    }
    if (direction === "import_route" && !form.dropoffContactPhone.trim()) {
      alert("Укажите телефон контакта на выгрузке — водителю критически важен номер на месте");
      return;
    }
    if (direction === "export_backhaul" && !form.pickupContact.trim()) {
      alert("Укажите контакт на погрузке — водителю нужен контакт на складе клиента");
      return;
    }
    if (!form.acceptedVatModes.length) {
      alert("Выберите хотя бы одну форму оплаты (НДС)");
      return;
    }
    if (form.deliveryDate && form.readyDate && new Date(form.deliveryDate) < new Date(form.readyDate)) {
      alert("Дата доставки не может быть раньше даты погрузки");
      return;
    }
    // R17: жёсткая валидация номеров контейнеров по ISO 6346 (структура + контрольная цифра).
    const containerNums = form.containerNumbersText
      .split(/[\s,;]+/)
      .map((s) => normalizeContainerNumber(s))
      .filter(Boolean);
    const invalidContainers = containerNums.filter((n) => !isValidContainerNumber(n));
    if (invalidContainers.length) {
      alert(
        `Проверьте номера контейнеров — неверный формат или контрольная цифра (ISO 6346):\n${invalidContainers.join(", ")}\n\nФормат: 4 буквы + 7 цифр, напр. MSCU1234565.`
      );
      return;
    }
    setLoading(true);

    const payload = buildPayload();
    const res = await fetch(editOrderId ? `/api/orders/${editOrderId}` : "/api/orders", {
      method: editOrderId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(
        editOrderId
          ? { ...payload, createCount: undefined, cargoWeights: undefined, changeReason: "Правка заявки до назначения" }
          : payload
      ),
    });
    const data = await res.json();
    if (res.ok) {
      const list = editOrderId ? [data] : data.orders || [data];
      setCreatedCount(list.length);
      setCreatedSummary(list);
      onCreated?.(list);
    } else {
      alert(data.error || (editOrderId ? "Ошибка сохранения заявки" : "Ошибка создания заявки"));
    }
    setLoading(false);
  }

  if (createdSummary) {
    const sample = createdSummary[0];
    const awaiting = createdSummary.some(
      (o) => o.financialAdmission === "awaiting_decision" || o.status === "awaiting_financial_decision"
    );
    return (
      <div className={embedded ? "space-y-6" : "max-w-3xl space-y-6"}>
        <div>
          <h1 className="text-2xl font-bold">{editOrderId ? "Заявка сохранена" : "Заявки созданы"}</h1>
          <p className="text-muted-foreground">
            {awaiting
              ? "Заявка ожидает финансового решения и не видна перевозчикам"
              : "Опубликовано на площадке для перевозчиков"}
          </p>
        </div>
        <Card title="Сводка">
          <dl className="grid gap-2 text-sm sm:grid-cols-2 mb-4">
            <div><dt className="text-muted-foreground">Кол-во заявок</dt><dd className="font-semibold">{createdCount}</dd></div>
            <div><dt className="text-muted-foreground">Тип ящика</dt><dd>{getContainerLabel(sample.containerTypeDetailed)}</dd></div>
            <div><dt className="text-muted-foreground">Вес</dt><dd>{sample.cargoWeight ? `${(sample.cargoWeight / 1000).toLocaleString("ru-RU", { maximumFractionDigits: 2 })} т` : "—"}</dd></div>
            <div><dt className="text-muted-foreground">Маршрут</dt><dd>{sample.pickupCity} → {sample.dropoffCity}</dd></div>
          </dl>
          <div className="space-y-2 border-t border-border pt-3">
            {createdSummary.map((o) => (
              <button
                key={o.id}
                type="button"
                onClick={() => router.push(`${basePath}/orders/${o.id}`)}
                className="w-full text-left rounded-xl border border-border p-3 hover:bg-surface-hover transition-colors text-brand font-medium"
              >
                {o.orderNumber}
              </button>
            ))}
          </div>
        </Card>
        <div className="flex flex-wrap gap-3">
          {awaiting && (
            <Button onClick={() => router.push(`${creditHref}?orderId=${sample.id}`)}>
              Отправить на согласование лимита
            </Button>
          )}
          <Button onClick={() => (embedded ? onCancel?.() : router.push(basePath))} variant={awaiting ? "secondary" : "primary"}>
            К моим заявкам
          </Button>
          <Button variant="secondary" onClick={() => { setCreatedSummary(null); setForm((f) => ({ ...f, containerCount: 1 })); }}>
            Создать ещё
          </Button>
        </div>
      </div>
    );
  }

  const cargoFields = (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <Input
        label="Наименование груза *"
        value={form.cargoName}
        onChange={(e) => update("cargoName", e.target.value)}
        required
        className="sm:col-span-2 lg:col-span-2"
      />
      <Input
        label="Тип груза (для поиска)"
        value={form.cargoType}
        onChange={(e) => update("cargoType", e.target.value)}
        placeholder="напр. продукты, стройматериалы"
      />
      <div className="space-y-1.5">
        <span className="text-sm font-medium text-foreground/80">ADR</span>
        <input
          type="number"
          min={1}
          max={9}
          placeholder="1–9"
          value={form.adrClassInput}
          onChange={(e) => update("adrClassInput", e.target.value)}
          className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
      </div>
      <Select
        label="Таможня"
        options={CUSTOMS_REGIME_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
        value={form.customsRegime}
        onChange={(e) => update("customsRegime", e.target.value)}
      />
      {form.customsRegime === "TT" && (
        <Input
          label="Адрес таможни *"
          value={form.customsAddress}
          onChange={(e) => update("customsAddress", e.target.value)}
          required
        />
      )}
      <Select
        label="Линия"
        options={
          LINE_SELECT_OPTIONS.some((o) => o.value === form.shippingLine)
            ? [...LINE_SELECT_OPTIONS]
            : [...LINE_SELECT_OPTIONS, { value: form.shippingLine, label: form.shippingLine }]
        }
        value={form.shippingLine}
        onChange={(e) => update("shippingLine", e.target.value)}
      />
      <Select
        label="Тип контейнера (основной)"
        options={CONTAINER_TYPES_DETAILED.map((c) => ({ value: c.value, label: c.label }))}
        value={form.containerTypeDetailed}
        onChange={(e) => update("containerTypeDetailed", e.target.value)}
      />
      <Select
        label="Упаковка груза"
        options={PACKAGING_OPTIONS.map((p) => ({ value: p, label: p }))}
        value={form.packaging}
        onChange={(e) => update("packaging", e.target.value)}
      />
      {/* 6.5 Дополнительные типы контейнеров — по каждому создаётся отдельная заявка.
          На импорте заказчик получает готовый контейнер линии — доп. типы тут неприменимы,
          поэтому блок показываем только для экспорта/обратной загрузки. */}
      {direction === "export_backhaul" && (
        <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
          <span className="text-sm font-medium text-foreground/80">Дополнительные типы контейнеров (по каждому — своя заявка)</span>
          <div className="flex flex-wrap gap-2">
            {CONTAINER_TYPES_DETAILED.filter((c) => c.value !== form.containerTypeDetailed).map((c) => {
              const checked = form.extraContainerTypes.includes(c.value);
              return (
                <label
                  key={c.value}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                    checked ? "border-brand bg-brand/10 text-brand" : "border-border hover:border-brand/30"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() =>
                      setForm((f) => ({
                        ...f,
                        extraContainerTypes: checked
                          ? f.extraContainerTypes.filter((v) => v !== c.value)
                          : [...f.extraContainerTypes, c.value],
                      }))
                    }
                  />
                  {c.value}
                </label>
              );
            })}
          </div>
        </div>
      )}
      {/* 6.16 Номера контейнеров — ISO 6346: ровно 4 буквы + 7 цифр (MSCU1234565) */}
      <div className="sm:col-span-2 lg:col-span-3 space-y-1.5">
        <span className="text-sm font-medium text-foreground/80">
          Номера контейнеров (через пробел/запятую, необязательно)
        </span>
        <input
          value={form.containerNumbersText}
          onChange={(e) => update("containerNumbersText", maskContainerNumbersInput(e.target.value))}
          placeholder="MSCU1234565, TCLU7654321"
          maxLength={80}
          className="w-full rounded-xl border border-border bg-surface px-3 py-2.5 text-sm uppercase placeholder:normal-case placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
        />
        <p className="text-[11px] text-muted-foreground">
          Формат: 4 латинские буквы + 7 цифр (например MSCU1234565). Больше символов ввести нельзя.
        </p>
        {form.containerNumbersText.trim() && (
          <p className="text-[11px]">
            {form.containerNumbersText
              .split(/[\s,;]+/)
              .filter(Boolean)
              .map((n) => {
                const ok = isValidContainerNumber(n);
                return (
                  <span key={n} className={ok ? "text-emerald-600 mr-2" : "text-amber-600 mr-2"}>
                    {normalizeContainerNumber(n)} {ok ? "✓" : "⚠ проверьте контрольную цифру"}
                  </span>
                );
              })}
          </p>
        )}
      </div>
      {is20ftContainer(form.containerTypeDetailed) && (
        <Select
          label="Как вести 20-футовый"
          options={[{ value: "", label: "Выберите способ" }, ...CONTAINER_CARRY_MODES.map((m) => ({ value: m.value, label: m.label }))]}
          value={form.containerCarryMode}
          onChange={(e) => update("containerCarryMode", e.target.value)}
          className="sm:col-span-2 lg:col-span-3"
        />
      )}
      <WeightRangeFields
        from={form.cargoWeightFrom}
        to={form.cargoWeightTo}
        onFrom={(v) => update("cargoWeightFrom", v)}
        onTo={(v) => {
          update("cargoWeightTo", v);
          setVehicleWeights([]);
        }}
        vehicleWeights={vehicleWeights}
        onVehicleWeightsChange={(weights) => {
          setVehicleWeights(weights);
          if (weights.length > 0) {
            setForm((f) => ({ ...f, containerCount: weights.length }));
          }
        }}
        onAutoSplit={autoSplitByVehicles}
      />
      {tareWeightTons && (
        <p className="text-xs text-muted-foreground self-end pb-2">
          С учётом тары: ~{tareWeightTons.toLocaleString("ru-RU", { maximumFractionDigits: 2 })} т
        </p>
      )}
      <label className="sm:col-span-2 lg:col-span-3 flex items-center gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={form.returnContainerRequired} onChange={(e) => update("returnContainerRequired", e.target.checked)} />
        Требуется возврат контейнера по инструкции линии
      </label>
    </div>
  );

  const documentsFields = (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Отметьте, какие документы потребуются к этой перевозке — попадёт в особые условия заявки.
      </p>
      <div className="flex flex-wrap gap-2">
        {ORDER_REQUIRED_DOC_OPTIONS.map((doc) => {
          const checked = requiredDocs.includes(doc.value);
          return (
            <label
              key={doc.value}
              className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm cursor-pointer transition-colors ${
                checked ? "border-brand bg-brand/10 text-brand" : "border-border hover:border-brand/30"
              }`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() =>
                  setRequiredDocs((prev) =>
                    checked ? prev.filter((v) => v !== doc.value) : [...prev, doc.value]
                  )
                }
              />
              <FileCheck2 size={14} className={checked ? "text-brand" : "text-muted-foreground"} />
              {doc.label}
            </label>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className={embedded ? "space-y-4" : "max-w-4xl space-y-5"}>
      {!embedded && (
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-2xl font-bold">{editOrderId ? "Редактирование заявки" : "Новая заявка на перевозку"}</h1>
            <p className="text-muted-foreground">
              {shipperOptions?.length ? "Ручное создание РУСИНВЕСТ" : "Контейнер или груз в контейнере"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isShipperCabinet && templates.length > 0 && (
              <select
                className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs"
                defaultValue=""
                onChange={(e) => {
                  const tpl = templates.find((t) => t.id === e.target.value);
                  if (tpl?.payload) applyOrderSeed(tpl.payload);
                  e.target.value = "";
                }}
              >
                <option value="">Шаблон…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <Button type="button" variant="outline" size="sm" onClick={copyFromPrevious} disabled={copyBusy}>
              {copyBusy ? "Загрузка…" : "Заполнить из предыдущей заявки"}
            </Button>
          </div>
        </div>
      )}

      {shipperOptions && shipperOptions.length > 0 && (
        <Select
          label="Заказчик *"
          options={[{ value: "", label: "Выберите заказчика" }, ...shipperOptions.map((c) => ({ value: c.id, label: c.companyName }))]}
          value={shipperCompanyId}
          onChange={(e) => setShipperCompanyId(e.target.value)}
        />
      )}

      {/* Top-bar: направление — самый заметный переключатель формы, определяет весь дальнейший набор полей */}
      <div className="flex items-center justify-between gap-3 flex-wrap rounded-2xl border border-border bg-surface p-2">
        <div className="flex gap-2 flex-wrap">
          {DIRECTION_TABS.map((tab) => {
            const styles = DIRECTION_TAB_STYLES[tab.id];
            const active = direction === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setDirection(tab.id);
                  if (tab.id === "export_backhaul") {
                    onExportPortChange(form.exportPortCode);
                  } else {
                    onImportPortChange(form.portCode);
                  }
                }}
                className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                  active ? styles.active : styles.inactive
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
        {embedded && (
          <div className="flex flex-wrap items-center gap-2">
            {isShipperCabinet && templates.length > 0 && (
              <select
                className="rounded-xl border border-border bg-surface px-3 py-1.5 text-xs"
                defaultValue=""
                onChange={(e) => {
                  const tpl = templates.find((t) => t.id === e.target.value);
                  if (tpl?.payload) applyOrderSeed(tpl.payload);
                  e.target.value = "";
                }}
              >
                <option value="">Шаблон…</option>
                {templates.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            )}
            <Button type="button" variant="outline" size="sm" onClick={copyFromPrevious} disabled={copyBusy}>
              {copyBusy ? "Загрузка…" : "Заполнить из предыдущей заявки"}
            </Button>
          </div>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <Card noPadding>
          <div className="border-b border-border px-5 py-3">
            <SectionHeading icon={<Info size={16} />} title="Основное" />
          </div>
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
            <DateInput label="Дата погрузки *" value={form.readyDate} onChange={(e) => update("readyDate", e.target.value)} required />
            <div className="space-y-1.5">
              <Select
                label="Окно погрузки, + дней"
                options={READY_DATE_PLUS_DAYS_OPTIONS}
                value={form.readyDatePlusDays}
                onChange={(e) => update("readyDatePlusDays", e.target.value)}
              />
              {readyDateTo && readyDateTo !== form.readyDate && (
                <p className="text-[11px] text-muted-foreground">до {readyDateTo.split("-").reverse().join(".")}</p>
              )}
            </div>
            <DateInput label="Дата доставки" value={form.deliveryDate} onChange={(e) => update("deliveryDate", e.target.value)} min={form.readyDate} />
            <Input label="Время доставки" type="time" value={form.deliveryTime} onChange={(e) => update("deliveryTime", e.target.value)} />
            <div className="space-y-1.5">
              <Input
                label="Кол-во заявок"
                type="number"
                min={1}
                max={50}
                value={form.containerCount}
                onChange={(e) => update("containerCount", e.target.value)}
              />
              {vehiclesHint && <p className="text-[11px] text-brand">{vehiclesHint}</p>}
            </div>
          </div>
        </Card>

        <Card noPadding>
          <div className="border-b border-border px-5 py-3">
            <SectionHeading icon={<MapPin size={16} />} title="Маршрут" />
          </div>
          <div className="p-5">
          {direction === "import_route" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <Select
                label="Порт"
                options={PORT_SELECT_OPTIONS.filter((o) => o.value)}
                value={form.portCode}
                onChange={(e) => onImportPortChange(e.target.value)}
                required
              />
              <Input
                label="Терминал"
                value={form.terminal}
                onChange={(e) => update("terminal", e.target.value)}
                placeholder="Напр. НУТЭП / склад"
              />
              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <CityAutocomplete label="Город погрузки" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} />
                <AddressAutocomplete label="Адрес погрузки" value={form.pickupAddress} city={form.pickupCity} onChange={(v) => update("pickupAddress", v)} />
              </div>
              <div className="sm:col-span-2 grid gap-4 sm:grid-cols-2">
                <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
                <AddressAutocomplete
                  label="Адрес выгрузки *"
                  value={form.dropoffAddress}
                  city={form.dropoffCity}
                  onChange={(v) => {
                    update("dropoffAddress", v);
                    void suggestContact(v, form.dropoffCity, "dropoffContactPhone");
                  }}
                  required
                />
              </div>
              <Input
                label="ФИО контакта на выгрузке"
                value={form.dropoffContactName}
                onChange={(e) => update("dropoffContactName", e.target.value)}
              />
              <Input
                label="Телефон на выгрузке *"
                type="tel"
                value={form.dropoffContactPhone}
                onChange={(e) => update("dropoffContactPhone", maskPhoneInput(e.target.value))}
                placeholder="+7 (___) ___-__-__"
                required
              />
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <CityAutocomplete label="Город погрузки *" value={form.pickupCity} onChange={(v) => update("pickupCity", v)} required />
              <AddressAutocomplete
                label="Адрес погрузки *"
                value={form.pickupAddress}
                city={form.pickupCity}
                onChange={(v) => {
                  update("pickupAddress", v);
                  void suggestContact(v, form.pickupCity, "pickupContact");
                }}
                required
              />
              <CityAutocomplete label="Город выгрузки *" value={form.dropoffCity} onChange={(v) => update("dropoffCity", v)} required />
              <AddressAutocomplete label="Адрес выгрузки *" value={form.dropoffAddress} city={form.dropoffCity} onChange={(v) => update("dropoffAddress", v)} required />
              {/* Терминал у порта выгрузки — важно для экспорта/обратной загрузки, чтобы водитель знал, куда именно сдавать контейнер */}
              <Select
                label="Порт выгрузки"
                options={PORT_SELECT_OPTIONS.filter((o) => o.value)}
                value={form.exportPortCode}
                onChange={(e) => onExportPortChange(e.target.value)}
              />
              <Input
                label="Терминал"
                value={form.terminal}
                onChange={(e) => update("terminal", e.target.value)}
                placeholder="Напр. НУТЭП / склад"
              />
              <Input
                label="Контакт на погрузке *"
                value={form.pickupContact}
                onChange={(e) => update("pickupContact", maskPhoneInput(e.target.value))}
                placeholder="+7 (___) ___-__-__"
                required
              />
            </div>
          )}
          </div>
        </Card>

        <Card noPadding>
          <div className="border-b border-border px-5 py-3">
            <SectionHeading icon={<Package size={16} />} title="Груз" />
          </div>
          <div className="p-5">{cargoFields}</div>
        </Card>

        <Card noPadding>
          <div className="border-b border-border px-5 py-3">
            <SectionHeading icon={<Wallet size={16} />} title="Финансы" />
          </div>
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="space-y-2">
              <RateCalculatorInput
                label={form.rateUnit === "per_ton" ? "Ставка перевозчику (₽/тонна) *" : "Ставка перевозчику (₽) *"}
                value={form.ratePrice}
                onChange={(v) => update("ratePrice", v)}
                required
                distanceKm={distanceKm}
              />
              <Select
                label="Единица ставки"
                options={[...RATE_UNIT_OPTIONS]}
                value={form.rateUnit}
                onChange={(e) => update("rateUnit", e.target.value)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={async () => {
                  const params = new URLSearchParams({
                    pickupCity: form.pickupCity,
                    dropoffCity: form.dropoffCity,
                    orderDirection: direction,
                    portCode: direction === "import_route" ? form.portCode : form.exportPortCode,
                  });
                  const res = await fetch(`/api/market-rate?${params}`);
                  const data = await res.json();
                  if (data.rate) update("ratePrice", String(data.rate));
                  else alert("Не удалось рассчитать ставку для маршрута");
                }}
              >
                Рассчитать рыночную ставку
              </Button>
            </div>
            <div className="sm:col-span-2 space-y-2">
              <span className="text-sm font-medium text-foreground/80">Формы оплаты (НДС) — можно несколько</span>
              <div className="flex flex-wrap gap-2">
                {VAT_MODE_OPTIONS.map((v) => {
                  const checked = form.acceptedVatModes.includes(v.value);
                  return (
                    <label
                      key={v.value}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-sm cursor-pointer transition-colors ${
                        checked ? "border-brand bg-brand/10 text-brand" : "border-border hover:border-brand/30"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => {
                          const next = checked
                            ? form.acceptedVatModes.filter((m) => m !== v.value)
                            : [...form.acceptedVatModes, v.value];
                          setForm((f) => ({
                            ...f,
                            acceptedVatModes: next,
                            vatMode: next[0] || f.vatMode,
                          }));
                        }}
                      />
                      {v.label}
                    </label>
                  );
                })}
              </div>
            </div>
            <Select
              label="Условия оплаты"
              options={[...PAYMENT_TERMS_OPTIONS]}
              value={form.paymentTerms}
              onChange={(e) => update("paymentTerms", e.target.value)}
            />
            <div className="sm:col-span-2">
              <Textarea label="Особые условия" value={form.specialRequirements} onChange={(e) => update("specialRequirements", e.target.value)} />
            </div>
          </div>
        </Card>

        <Card noPadding>
          <div className="border-b border-border px-5 py-3">
            <SectionHeading icon={<FileCheck2 size={16} />} title="Документы" hint="необязательно" />
          </div>
          <div className="p-5">{documentsFields}</div>
        </Card>

        <div className="flex gap-3 flex-wrap">
          <Button type="submit" size="lg" disabled={loading}>
            {loading ? (editOrderId ? "Сохранение..." : "Создание...") : editOrderId ? "Сохранить заявку" : `Создать ${form.containerCount > 1 ? `${form.containerCount} заявки` : "заявку"}`}
          </Button>
          {isShipperCabinet && (
            <Button type="button" variant="secondary" onClick={() => void saveAsTemplate()}>
              Сохранить как шаблон
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => (embedded ? onCancel?.() : router.back())}>
            Отмена
          </Button>
        </div>
      </form>
    </div>
  );
}
