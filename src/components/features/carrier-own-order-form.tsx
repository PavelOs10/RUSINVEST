"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Plus,
  Copy,
  Trash2,
  ChevronUp,
  ChevronDown,
} from "lucide-react";
import { Button, Input, Select, Card, Tabs, Badge } from "@/components/ui";
import { TripExpensePhotoCards, type TripExpenseFieldKey } from "@/components/features/trip-expense-photo-cards";
import { TripEconomyIntegrationsBanner } from "@/components/features/trip-economy-integrations-banner";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { DialogModal } from "@/components/ui/dialog-modal";
import { TripDocumentsPanel } from "@/components/features/trip-documents-panel";
import {
  ORDER_DIRECTION_OPTIONS,
  DIRECTION_TAB_STYLES,
} from "@/lib/order-options";
import {
  PAYMENT_FORM_OPTIONS,
  PAYMENT_CONDITION_OPTIONS,
  TRANSPORT_STATUS_OPTIONS,
  defaultRoutePoints,
  emptyRoutePoint,
  applyPortToPoint,
  cascadeContainerToFollowing,
  cascadeLinkedRouteFields,
  applyEmptyCargoRules,
  hasExportRequiredPoints,
  isEmptyCargoPoint,
  ensureImportEmptyReturn,
  formatOwnOrderCreatedAt,
  normalizePaymentForm,
  type RoutePointInput,
} from "@/lib/carrier-own-order-options";
import { estimateStopsDistanceKm } from "@/lib/distances";
import { maskInn, maskPhoneInput, maskPlateRu, maskTrailerPlateRu, maskContainerNumbersInput } from "@/lib/formatters";
import { fetchWithTimeout, FetchTimeoutError, formatCurrency } from "@/lib/utils";
import { CollapsibleRouteMap } from "@/components/features/collapsible-route-map";
import { OwnOrderRouteTable } from "@/components/features/own-order-route-table";
import { OwnOrderSettlements } from "@/components/features/own-order-settlements";
import { TripMoneyPage } from "@/components/features/trip-money-page";
import { TripEpdPanel } from "@/components/features/trip-epd-panel";
import { TripTimeline } from "@/components/features/tables";
import { OrderParticipantsBlock } from "@/components/features/order-participants-block";
import { partyFromCustomer } from "@/lib/transport-participants";
import {
  ETRN_MAPPING_VERSION,
  emptyEtrnParticipants,
  parseEtrnParticipants,
  type EtrnParticipants,
} from "@/lib/etrn-ruleset";
import { requiredDocsForOrder } from "@/lib/document-access";

type TripInvoice = {
  id: string;
  invoiceNumber: string;
  amount: number;
  status: string;
  dueDate: string;
  paidAt?: string | null;
  updNumber?: string | null;
  description?: string | null;
  markedForDeletion?: boolean;
};

type TruckOption = {
  id: string;
  label: string;
  assignedTrailerId?: string | null;
  vin?: string | null;
  operationBan?: boolean;
  operationBanProblem?: { id: string; number: string; title: string } | null;
};
type TrailerOption = { id: string; label: string; vin?: string | null };
type DriverOption = {
  id: string;
  label: string;
  assignedVehicleId?: string | null;
  phone?: string | null;
  inn?: string | null;
  licenseNumber?: string | null;
};

type CustomerContact = { id: string; fullName: string; phone: string | null; email: string | null };
type Customer = {
  id: string;
  inn: string;
  name: string;
  address?: string | null;
  kpp?: string | null;
  contacts: CustomerContact[];
};

type DocItem = {
  id: string;
  documentType: string;
  fileName: string;
  verificationStatus: string;
  reviewComment?: string | null;
  uploadedAt: string;
  uploadedBy?: { fullName: string };
};

type InitialData = {
  externalCustomerName?: string | null;
  externalCustomerPhone?: string | null;
  externalCustomerInn?: string | null;
  carrierCustomerId?: string | null;
  customerContactName?: string | null;
  customerContactPhone?: string | null;
  customerContactEmail?: string | null;
  paymentForm?: string | null;
  paymentConditions?: string | null;
  deferredPayment?: string | null;
  linkedPlatformOrderId?: string | null;
  transportStatus?: string | null;
  specialRequirements?: string | null;
  pickupCity?: string;
  pickupAddress?: string;
  dropoffCity?: string;
  dropoffAddress?: string;
  ratePrice?: number | string;
  orderDirection?: string | null;
  distanceKm?: number | null;
  actualDistanceKm?: number | null;
  assignedVehicleId?: string | null;
  assignedTrailerId?: string | null;
  assignedDriverId?: string | null;
  assignedDriver2Id?: string | null;
  carrierInternalNumber?: string | null;
  orderNumber?: string | null;
  createdAt?: string | Date | null;
  myOrganization?: string | null;
  myOrganizationInn?: string | null;
  myOrganizationPhone?: string | null;
  transportParticipants?: EtrnParticipants | null;
  requiredDocumentTypes?: string[] | null;
  routePoints?: RoutePointInput[];
  containerNumbers?: string[] | null;
  documents?: DocItem[];
  finance?: {
    driverPayment?: number | null;
    fuelCostEstimate?: number | null;
    platonCost?: number | null;
    avtodorCost?: number | null;
    perDiemCost?: number | null;
    repairCost?: number | null;
    extraCosts?: number | null;
    clientDueDate?: string | Date | null;
    clientPaidAt?: string | Date | null;
  } | null;
};

const TABS = [
  { id: "main", label: "Основное" },
  { id: "trip-money", label: "Деньги на рейс", platformOnly: true },
  { id: "epd", label: "ЭПД" },
  { id: "docs", label: "Копии документов" },
  { id: "settlements", label: "Исходящие / Взаиморасчёты" },
  { id: "economy", label: "Экономика рейса" },
  { id: "timeline", label: "Хронология" },
] as const;

function plateLabel(make: string, model: string, number: string) {
  return [make, model, number].filter(Boolean).join(" ").trim() || number;
}

/** Заголовок раздела: компактный светло-бордовый номер перед названием. */
function SectionTitle({ index, children }: { index: number; children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-2">
      <span className="flex h-5 w-5 items-center justify-center rounded-md bg-brand/10 text-[11px] font-semibold text-brand">
        {index}
      </span>
      {children}
    </span>
  );
}

export function CarrierOwnOrderForm({
  trucks,
  trailers,
  drivers,
  tripId,
  orderId,
  initial,
  events,
  source = "carrier_own",
  statusActions,
}: {
  trucks: TruckOption[];
  trailers: TrailerOption[];
  drivers: DriverOption[];
  tripId?: string;
  orderId?: string;
  initial?: InitialData;
  events?: unknown[];
  source?: "carrier_own" | "platform";
  statusActions?: ReactNode;
}) {
  const isPlatform = source === "platform";
  const tabs = TABS.filter((t) => !("platformOnly" in t && t.platformOnly) || isPlatform);
  const router = useRouter();
  const [tab, setTab] = useState("main");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [modalError, setModalError] = useState("");
  const [savedNotice, setSavedNotice] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerModal, setCustomerModal] = useState(false);
  const [contactModal, setContactModal] = useState(false);
  const [driverModal, setDriverModal] = useState(false);
  const [truckModal, setTruckModal] = useState(false);
  const [trailerModal, setTrailerModal] = useState(false);
  const [newInn, setNewInn] = useState("");
  const [newContact, setNewContact] = useState({ fullName: "", phone: "", email: "" });
  const [newDriver, setNewDriver] = useState({ lastName: "", firstName: "", middleName: "", phone: "" });
  const [newTruck, setNewTruck] = useState({ make: "", model: "", truckNumber: "" });
  const [newTrailer, setNewTrailer] = useState({ make: "", model: "", truckNumber: "" });
  const [innLoading, setInnLoading] = useState(false);
  const [quickLoading, setQuickLoading] = useState(false);
  const [selectedRouteIdx, setSelectedRouteIdx] = useState(0);
  const [invoices, setInvoices] = useState<TripInvoice[]>([]);
  const [secondDriver, setSecondDriver] = useState(Boolean(initial?.assignedDriver2Id));
  const [economyLoading, setEconomyLoading] = useState(false);
  const [truckList, setTruckList] = useState(trucks);
  const [trailerList, setTrailerList] = useState(trailers);
  const [driverList, setDriverList] = useState(drivers);
  const [internalNumber, setInternalNumber] = useState(initial?.carrierInternalNumber || "");
  const [createdAt] = useState(initial?.createdAt || new Date().toISOString());
  const dirtyRef = useRef(false);
  const routeManualRef = useRef(Boolean(initial?.routePoints?.length));

  const [form, setForm] = useState({
    carrierCustomerId: initial?.carrierCustomerId || "",
    externalCustomerName: initial?.externalCustomerName || "",
    externalCustomerInn: initial?.externalCustomerInn || "",
    customerContactName: initial?.customerContactName || "",
    customerContactPhone: initial?.customerContactPhone
      ? maskPhoneInput(initial.customerContactPhone)
      : "",
    customerContactEmail: initial?.customerContactEmail || "",
    externalCustomerPhone: initial?.externalCustomerPhone
      ? maskPhoneInput(initial.externalCustomerPhone)
      : "",
    orderDirection: initial?.orderDirection || "import_route",
    ratePrice: initial?.ratePrice != null ? String(initial.ratePrice) : "",
    paymentForm: normalizePaymentForm(initial?.paymentForm) || "",
    paymentConditions: initial?.paymentConditions || "originals",
    deferredPayment: initial?.deferredPayment || "",
    linkedPlatformOrderId: initial?.linkedPlatformOrderId || "",
    transportStatus: initial?.transportStatus || "",
    specialRequirements: initial?.specialRequirements || "",
    assignedVehicleId: initial?.assignedVehicleId || "",
    assignedTrailerId: initial?.assignedTrailerId || "",
    assignedDriverId: initial?.assignedDriverId || "",
    assignedDriver2Id: initial?.assignedDriver2Id || "",
    driverPayment: initial?.finance?.driverPayment != null ? String(initial.finance.driverPayment) : "",
    fuelCostEstimate:
      initial?.finance?.fuelCostEstimate != null ? String(initial.finance.fuelCostEstimate) : "",
    platonCost: initial?.finance?.platonCost != null ? String(initial.finance.platonCost) : "",
    avtodorCost: initial?.finance?.avtodorCost != null ? String(initial.finance.avtodorCost) : "",
    perDiemCost: initial?.finance?.perDiemCost != null ? String(initial.finance.perDiemCost) : "",
    repairCost: initial?.finance?.repairCost != null ? String(initial.finance.repairCost) : "",
    extraCosts: initial?.finance?.extraCosts != null ? String(initial.finance.extraCosts) : "",
    clientDueDate: initial?.finance?.clientDueDate
      ? new Date(initial.finance.clientDueDate).toISOString().slice(0, 10)
      : "",
    clientPaidAt: initial?.finance?.clientPaidAt
      ? new Date(initial.finance.clientPaidAt).toISOString().slice(0, 10)
      : "",
  });

  const [routePoints, setRoutePoints] = useState<RoutePointInput[]>(() => {
    const direction = initial?.orderDirection || "import_route";
    if (initial?.routePoints?.length) {
      return direction === "import_route"
        ? ensureImportEmptyReturn(initial.routePoints)
        : initial.routePoints;
    }
    return defaultRoutePoints(direction);
  });
  const [participants, setParticipants] = useState<EtrnParticipants>(() =>
    initial?.transportParticipants ? parseEtrnParticipants(initial.transportParticipants) : emptyEtrnParticipants()
  );
  const [requiredDocTypes, setRequiredDocTypes] = useState<string[]>(() => initial?.requiredDocumentTypes || []);

  const markDirty = () => {
    dirtyRef.current = true;
    setSavedNotice("");
  };

  const loadCustomers = useCallback(async () => {
    try {
      const res = await fetch("/api/carrier-customers");
      const json = await res.json();
      if (res.ok) setCustomers(Array.isArray(json.customers) ? json.customers : []);
    } catch {
      /* ignore */
    }
  }, []);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const loadInvoices = useCallback(async () => {
    if (!tripId) {
      setInvoices([]);
      return;
    }
    try {
      const res = await fetch("/api/finance");
      const json = await res.json();
      if (res.ok && Array.isArray(json.invoices)) {
        setInvoices(
          json.invoices
            .filter((inv: { tripId?: string; trip?: { id?: string } }) => inv.tripId === tripId || inv.trip?.id === tripId)
            .map((inv: TripInvoice & { amount?: number | string }) => ({
              id: inv.id,
              invoiceNumber: inv.invoiceNumber,
              amount: Number(inv.amount) || 0,
              status: inv.status,
              dueDate: inv.dueDate,
              paidAt: inv.paidAt,
              updNumber: inv.updNumber,
              description: inv.description,
              markedForDeletion: inv.status === "cancelled",
            }))
        );
      }
    } catch {
      /* ignore */
    }
  }, [tripId]);

  useEffect(() => {
    loadInvoices();
  }, [loadInvoices]);

  useEffect(() => {
    if (!isPlatform && tab === "trip-money") setTab("main");
  }, [isPlatform, tab]);

  function setField(key: keyof typeof form, value: string) {
    markDirty();
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const selectedCustomer = customers.find((c) => c.id === form.carrierCustomerId);

  function onCustomerSelect(customerId: string) {
    const c = customers.find((x) => x.id === customerId);
    markDirty();
    setForm((prev) => ({
      ...prev,
      carrierCustomerId: customerId,
      externalCustomerName: c?.name || "",
      externalCustomerInn: c?.inn || "",
      customerContactName: c?.contacts[0]?.fullName || "",
      customerContactPhone: c?.contacts[0]?.phone ? maskPhoneInput(c.contacts[0].phone) : "",
      customerContactEmail: c?.contacts[0]?.email || "",
    }));
  }

  function onContactSelect(contactId: string) {
    const c = selectedCustomer?.contacts.find((x) => x.id === contactId);
    if (!c) return;
    markDirty();
    setForm((prev) => ({
      ...prev,
      customerContactName: c.fullName,
      customerContactPhone: c.phone ? maskPhoneInput(c.phone) : "",
      customerContactEmail: c.email || "",
    }));
  }

  function onDriverChange(driverId: string) {
    markDirty();
    setForm((prev) => {
      const next = { ...prev, assignedDriverId: driverId };
      const driver = driverList.find((d) => d.id === driverId);
      if (driver?.assignedVehicleId) {
        next.assignedVehicleId = driver.assignedVehicleId;
        const truck = truckList.find((t) => t.id === driver.assignedVehicleId);
        if (truck?.assignedTrailerId) next.assignedTrailerId = truck.assignedTrailerId;
      }
      return next;
    });
  }

  function onTruckChange(truckId: string) {
    markDirty();
    setForm((prev) => {
      const truck = truckList.find((t) => t.id === truckId);
      return {
        ...prev,
        assignedVehicleId: truckId,
        assignedTrailerId: truck?.assignedTrailerId || prev.assignedTrailerId,
      };
    });
  }

  function onDirectionChange(value: string) {
    markDirty();
    setForm((prev) => ({ ...prev, orderDirection: value }));
    if (!tripId && !routeManualRef.current) {
      setRoutePoints(defaultRoutePoints(value));
      setSelectedRouteIdx(0);
      return;
    }
    if (value === "import_route") {
      setRoutePoints((prev) => ensureImportEmptyReturn(prev));
    }
  }

  function updatePoint(index: number, key: keyof RoutePointInput, value: string) {
    markDirty();
    routeManualRef.current = true;
    setRoutePoints((prev) => {
      let next = prev.map((p, i) => {
        if (i !== index) return p;
        if (key === "portCode") return applyPortToPoint(p, value);
        if (key === "pointType") {
          const nextPoint = { ...p, pointType: value };
          return isEmptyCargoPoint(value) ? { ...nextPoint, weightTons: "", cargoName: "" } : nextPoint;
        }
        return { ...p, [key]: value };
      });
      if (key === "containerType" || key === "extras" || key === "weightTons" || key === "cargoName") {
        next = cascadeLinkedRouteFields(next, index, key);
      }
      if (key === "pointType") next = applyEmptyCargoRules(next);
      return next;
    });
  }

  function addPoint() {
    markDirty();
    routeManualRef.current = true;
    setRoutePoints((prev) => {
      const src = prev.find((p) => p.containerType || p.extras) || prev[prev.length - 1];
      const extra = emptyRoutePoint(prev.length ? "unloading" : "loading");
      if (src) {
        extra.containerType = src.containerType || "";
        extra.extras = src.extras || "";
      }
      return [...prev, extra];
    });
    setSelectedRouteIdx(routePoints.length);
  }

  function copyPoint() {
    const src = routePoints[selectedRouteIdx];
    if (!src) return;
    markDirty();
    routeManualRef.current = true;
    setRoutePoints((prev) => [...prev, { ...src, id: undefined }]);
    setSelectedRouteIdx(routePoints.length);
  }

  function removePoint() {
    if (routePoints.length <= 1) return;
    markDirty();
    routeManualRef.current = true;
    setRoutePoints((prev) => prev.filter((_, i) => i !== selectedRouteIdx));
    setSelectedRouteIdx((i) => Math.max(0, i - 1));
  }

  function movePoint(index: number, dir: -1 | 1) {
    const to = index + dir;
    if (to < 0 || to >= routePoints.length) return;
    markDirty();
    routeManualRef.current = true;
    setRoutePoints((prev) => {
      const next = [...prev];
      const [row] = next.splice(index, 1);
      next.splice(to, 0, row);
      return next;
    });
    setSelectedRouteIdx(to);
  }

  async function saveCustomerByInn() {
    const inn = maskInn(newInn);
    if (inn.length !== 10 && inn.length !== 12) {
      setModalError("Укажите корректный ИНН (10 или 12 цифр)");
      return;
    }
    setInnLoading(true);
    setModalError("");
    setError("");
    try {
      const res = await fetchWithTimeout("/api/carrier-customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ inn }),
      });
      const data = await res.json();
      if (!res.ok) {
        setModalError(data.error || "Не удалось сохранить заказчика");
        return;
      }
      const customer = data.customer as Customer;
      setCustomers((prev) => {
        if (prev.some((c) => c.id === customer.id)) {
          return prev.map((c) => (c.id === customer.id ? customer : c));
        }
        return [...prev, customer];
      });
      markDirty();
      setForm((prev) => ({
        ...prev,
        carrierCustomerId: customer.id,
        externalCustomerName: customer.name || "",
        externalCustomerInn: customer.inn || "",
        customerContactName: customer.contacts?.[0]?.fullName || "",
        customerContactPhone: customer.contacts?.[0]?.phone ? maskPhoneInput(customer.contacts[0].phone) : "",
        customerContactEmail: customer.contacts?.[0]?.email || "",
      }));
      setCustomerModal(false);
      setNewInn("");
      setModalError("");
    } catch (err) {
      setModalError(err instanceof FetchTimeoutError ? "Сервис ИНН не отвечает" : "Ошибка сохранения заказчика");
    } finally {
      setInnLoading(false);
    }
  }

  async function saveContact() {
    if (!form.carrierCustomerId) {
      setModalError("Сначала выберите заказчика");
      return;
    }
    if (!newContact.fullName.trim()) {
      setModalError("Укажите ФИО контактного лица");
      return;
    }
    setModalError("");
    setError("");
    const res = await fetch(`/api/carrier-customers/${form.carrierCustomerId}/contacts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(newContact),
    });
    const data = await res.json();
    if (!res.ok) {
      setModalError(data.error || "Не удалось добавить контакт");
      return;
    }
    markDirty();
    setForm((prev) => ({
      ...prev,
      customerContactName: newContact.fullName,
      customerContactPhone: maskPhoneInput(newContact.phone),
      customerContactEmail: newContact.email,
    }));
    await loadCustomers();
    setContactModal(false);
    setNewContact({ fullName: "", phone: "", email: "" });
  }

  async function saveQuickDriver() {
    if (!newDriver.lastName.trim() || !newDriver.firstName.trim()) {
      setModalError("Укажите фамилию и имя водителя");
      return;
    }
    if (!newDriver.phone.trim()) {
      setModalError("Укажите телефон водителя");
      return;
    }
    setQuickLoading(true);
    setModalError("");
    setError("");
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "driver",
        quick: true,
        lastName: newDriver.lastName.trim(),
        firstName: newDriver.firstName.trim(),
        middleName: newDriver.middleName.trim(),
        phones: [{ phone: newDriver.phone, label: "Основной" }],
        identityDocuments: [],
      }),
    });
    const data = await res.json();
    setQuickLoading(false);
    if (!res.ok) {
      setModalError(data.error || "Не удалось добавить водителя");
      return;
    }
    const option: DriverOption = {
      id: data.id,
      label: data.fullName || `${newDriver.lastName} ${newDriver.firstName}`.trim(),
      phone: data.phone || newDriver.phone,
      assignedVehicleId: data.assignedVehicleId || null,
    };
    setDriverList((prev) => [...prev, option]);
    onDriverChange(option.id);
    setDriverModal(false);
    setNewDriver({ lastName: "", firstName: "", middleName: "", phone: "" });
  }

  async function saveQuickVehicle(kind: "truck" | "trailer") {
    const src = kind === "truck" ? newTruck : newTrailer;
    if (!src.truckNumber.trim()) {
      setModalError(kind === "truck" ? "Укажите госномер тягача" : "Укажите госномер прицепа");
      return;
    }
    setQuickLoading(true);
    setModalError("");
    setError("");
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "vehicle",
        vehicleKind: kind,
        truckNumber: src.truckNumber,
        trailerNumber: kind === "trailer" ? src.truckNumber : undefined,
        make: src.make || null,
        model: src.model || null,
        makeModel: [src.make, src.model].filter(Boolean).join(" ") || null,
        displayName: plateLabel(src.make, src.model, src.truckNumber),
        vehicleType: kind === "trailer" ? "universal" : "container_truck",
      }),
    });
    const data = await res.json();
    setQuickLoading(false);
    if (!res.ok) {
      setModalError(data.error || "Не удалось добавить технику");
      return;
    }
    const label = plateLabel(src.make, src.model, src.truckNumber);
    if (kind === "truck") {
      const option: TruckOption = { id: data.id, label, assignedTrailerId: data.assignedTrailerId || null };
      setTruckList((prev) => [...prev, option]);
      markDirty();
      setForm((prev) => ({ ...prev, assignedVehicleId: option.id }));
      setTruckModal(false);
      setNewTruck({ make: "", model: "", truckNumber: "" });
    } else {
      const option: TrailerOption = { id: data.id, label };
      setTrailerList((prev) => [...prev, option]);
      markDirty();
      setForm((prev) => ({ ...prev, assignedTrailerId: option.id }));
      setTrailerModal(false);
      setNewTrailer({ make: "", model: "", truckNumber: "" });
    }
  }

  async function cancelInvoice(invoiceId: string) {
    if (!confirm("Пометить документ на удаление (отменить)?")) return;
    const res = await fetch("/api/finance", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ invoiceId, status: "cancelled" }),
    });
    if (res.ok) await loadInvoices();
    else setError((await res.json()).error || "Не удалось отменить");
  }

  async function pullEconomy() {
    if (!form.assignedVehicleId && !tripId) {
      setError("Укажите ТС или сохраните заявку для подтягивания расходов");
      return;
    }
    setEconomyLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (form.assignedVehicleId) params.set("vehicleId", form.assignedVehicleId);
      if (tripId) params.set("tripId", tripId);
      const res = await fetch(`/api/carrier-own-orders/economy?${params}`);
      const data = await res.json();
      if (res.ok && data.economy) {
        markDirty();
        setForm((prev) => ({
          ...prev,
          fuelCostEstimate: data.economy.fuel != null ? String(data.economy.fuel) : prev.fuelCostEstimate,
          repairCost: data.economy.repair != null ? String(data.economy.repair) : prev.repairCost,
          platonCost: data.economy.platon != null ? String(data.economy.platon) : prev.platonCost,
          avtodorCost: data.economy.avtodor != null ? String(data.economy.avtodor) : prev.avtodorCost,
          perDiemCost: data.economy.perDiem != null ? String(data.economy.perDiem) : prev.perDiemCost,
          driverPayment: data.economy.driverPay != null ? String(data.economy.driverPay) : prev.driverPayment,
        }));
      } else if (!res.ok) {
        setError(data.error || "Не удалось подтянуть расходы");
      }
    } catch {
      setError("Ошибка загрузки экономики");
    } finally {
      setEconomyLoading(false);
    }
  }

  async function handleSubmit(e: React.FormEvent, andClose = false) {
    e.preventDefault();
    if (!isPlatform && !form.carrierCustomerId) {
      setError("Выберите заказчика из справочника (добавьте по ИНН через «+»)");
      setTab("main");
      return;
    }
    if (!isPlatform && (!form.ratePrice || Number(form.ratePrice) <= 0)) {
      setError("Укажите сумму заявки");
      setTab("main");
      return;
    }
    if (!form.assignedDriverId) {
      setError("Нельзя сохранить заявку без водителя");
      setTab("main");
      return;
    }
    if (!form.assignedVehicleId) {
      setError("Нельзя сохранить заявку без тягача");
      setTab("main");
      return;
    }
    const bannedTruck = truckList.find((t) => t.id === form.assignedVehicleId);
    if (bannedTruck?.operationBan) {
      setError(
        `ТС нельзя назначить на рейс: действует запрет эксплуатации${
          bannedTruck.operationBanProblem
            ? ` по проблеме ${bannedTruck.operationBanProblem.number} «${bannedTruck.operationBanProblem.title}»`
            : ""
        }.`
      );
      setTab("main");
      return;
    }
    if (!isPlatform && !form.assignedTrailerId) {
      setError("Нельзя сохранить заявку без прицепа");
      setTab("main");
      return;
    }
    const points =
      !isPlatform && form.orderDirection === "import_route" ? ensureImportEmptyReturn(routePoints) : routePoints;
    if (!isPlatform && form.orderDirection === "export_backhaul" && !hasExportRequiredPoints(points)) {
      setError("Для экспорта нужны три обязательные точки: получение порожнего, загрузка и сдача груженого");
      setTab("main");
      return;
    }
    if (points !== routePoints) setRoutePoints(points);

    setLoading(true);
    setError("");
    setSavedNotice("");

    const payload = {
      carrierCustomerId: form.carrierCustomerId || null,
      externalCustomerName: form.externalCustomerName,
      externalCustomerInn: maskInn(form.externalCustomerInn) || null,
      orderDirection: form.orderDirection,
      linkedPlatformOrderId: form.linkedPlatformOrderId || null,
      transportStatus: form.transportStatus,
      specialRequirements: form.specialRequirements || null,
      assignedVehicleId: form.assignedVehicleId || null,
      assignedTrailerId: form.assignedTrailerId || null,
      assignedDriverId: form.assignedDriverId || null,
      assignedDriver2Id: secondDriver ? form.assignedDriver2Id || null : null,
      transportParticipants: { ...participants, mappingVersion: ETRN_MAPPING_VERSION },
      etrnMappingVersion: ETRN_MAPPING_VERSION,
      requiredDocumentTypes: requiredDocTypes,
      driverPayment: form.driverPayment ? Number(form.driverPayment) : null,
      fuelCostEstimate: form.fuelCostEstimate ? Number(form.fuelCostEstimate) : null,
      platonCost: form.platonCost ? Number(form.platonCost) : null,
      avtodorCost: form.avtodorCost ? Number(form.avtodorCost) : null,
      perDiemCost: form.perDiemCost ? Number(form.perDiemCost) : null,
      repairCost: form.repairCost ? Number(form.repairCost) : null,
      extraCosts: form.extraCosts ? Number(form.extraCosts) : null,
      clientDueDate: form.clientDueDate || null,
      clientPaidAt: form.clientPaidAt || null,
      ...(isPlatform
        ? {}
        : {
            paymentForm: form.paymentForm,
            paymentConditions: form.paymentConditions,
            deferredPayment: form.deferredPayment || null,
            customerContactName: form.customerContactName,
            customerContactPhone: form.customerContactPhone,
            customerContactEmail: form.customerContactEmail,
            externalCustomerPhone: form.externalCustomerPhone,
            ratePrice: Number(form.ratePrice),
            routePoints: points,
          }),
    };

    const url = tripId ? `/api/carrier-own-orders/${tripId}` : "/api/carrier-own-orders";
    const res = await fetch(url, {
      method: tripId ? "PATCH" : "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    setLoading(false);

    if (!res.ok) {
      setError(data.error || "Не удалось сохранить заявку");
      return;
    }

    dirtyRef.current = false;
    const nextId = data.id || data.data?.id || tripId;
    const savedNumber = data.order?.carrierInternalNumber || data.data?.order?.carrierInternalNumber;
    if (savedNumber) setInternalNumber(savedNumber);

    if (andClose) {
      router.push("/carrier/trips");
      router.refresh();
      return;
    }

    setSavedNotice("Сохранено");
    if (!tripId && nextId) {
      router.replace(`/carrier/trips/${nextId}`);
      router.refresh();
      return;
    }
    router.refresh();
  }

  function onCancel() {
    if (dirtyRef.current && !confirm("Отменить изменения без сохранения?")) return;
    router.push("/carrier/trips");
  }

  const driverPhone = driverList.find((d) => d.id === form.assignedDriverId)?.phone;
  const liveKm = useMemo(() => estimateStopsDistanceKm(routePoints), [routePoints]);
  const storedKm =
    initial?.distanceKm != null && Number(initial.distanceKm) > 0 ? Math.round(Number(initial.distanceKm)) : null;
  const plannedKm = liveKm || storedKm || 0;
  const actualKm =
    initial?.actualDistanceKm != null && Number(initial.actualDistanceKm) > 0
      ? Math.round(Number(initial.actualDistanceKm))
      : null;
  const revenue = Number(form.ratePrice) || 0;
  const costs =
    (Number(form.fuelCostEstimate) || 0) +
    (Number(form.platonCost) || 0) +
    (Number(form.avtodorCost) || 0) +
    (Number(form.perDiemCost) || 0) +
    (Number(form.driverPayment) || 0) +
    (Number(form.repairCost) || 0) +
    (Number(form.extraCosts) || 0);
  const margin = revenue - costs;
  const createdLabel = formatOwnOrderCreatedAt(createdAt);
  const isDraft = !tripId && !internalNumber;

  const routeSummary = useMemo(() => {
    const cities = routePoints.map((p) => p.city).filter(Boolean);
    if (cities.length >= 2) return `${cities[0]} — ${cities[cities.length - 1]}`;
    return "Маршрут не заполнен";
  }, [routePoints]);

  const containerNumber = useMemo(() => {
    const fromRoute = routePoints.map((p) => p.extras).find((v) => String(v || "").trim());
    if (fromRoute) return String(fromRoute).trim();
    return (initial?.containerNumbers || []).filter(Boolean).join(", ");
  }, [routePoints, initial?.containerNumbers]);

  return (
    <>
    <form onSubmit={(e) => handleSubmit(e, false)} className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            {isPlatform
              ? `Заявка ${initial?.orderNumber || internalNumber || ""}`
              : internalNumber
                ? `Заявка (создание) ${internalNumber} от ${createdLabel}`
                : "Заявка (создание)"}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <Badge
              status={isDraft ? "draft" : "in_progress"}
              label={isPlatform ? "Площадка РУСИНВЕСТ" : isDraft ? "Черновик" : "Сохранена"}
            />
            {isPlatform ? (
              <span>{initial?.orderNumber}</span>
            ) : internalNumber ? (
              <span>Внутренний номер {internalNumber}</span>
            ) : (
              <span>Внутренний номер будет присвоен после сохранения</span>
            )}
            <span>· {routeSummary}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {tab === "main" && (
            <>
              <Button type="submit" disabled={loading}>
                {loading ? "Сохранение…" : "Сохранить"}
              </Button>
              <Button
                type="button"
                variant="secondary"
                disabled={loading}
                onClick={(e) => handleSubmit(e as unknown as React.FormEvent, true)}
              >
                Сохранить и закрыть
              </Button>
            </>
          )}
          <Button type="button" variant="ghost" onClick={onCancel}>
            Отмена
          </Button>
        </div>
      </div>

      <Tabs tabs={[...tabs]} active={tab} onChange={setTab} />

      {statusActions && tab === "main" ? <div className="mb-1">{statusActions}</div> : null}

      {tab === "main" && (
        <div className="space-y-4">
          <div className="flex gap-2 rounded-2xl border border-border bg-surface p-2">
            {ORDER_DIRECTION_OPTIONS.filter((o) => o.value).map((o) => {
              const styles = DIRECTION_TAB_STYLES[o.value as keyof typeof DIRECTION_TAB_STYLES];
              const active = form.orderDirection === o.value;
              return (
                <button
                  key={o.value}
                  type="button"
                  onClick={() => onDirectionChange(o.value)}
                  className={`rounded-xl px-5 py-2.5 text-sm font-semibold transition-colors ${
                    active ? styles.active : styles.inactive
                  }`}
                >
                  {o.label}
                </button>
              );
            })}
          </div>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card compact title={<SectionTitle index={1}>Заказчик и оплата</SectionTitle>}>
              <div className="space-y-3">
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    {isPlatform ? (
                      <Input label="Заказчик" value={form.externalCustomerName} disabled />
                    ) : (
                      <Select
                      label="Заказчик *"
                      options={[
                        { value: "", label: "— выберите из справочника —" },
                        ...customers.map((c) => ({ value: c.id, label: `${c.name} (ИНН ${c.inn})` })),
                      ]}
                      value={form.carrierCustomerId}
                      onChange={(e) => onCustomerSelect(e.target.value)}
                    />
                    )}
                  </div>
                  {!isPlatform && (
                  <Button type="button" variant="secondary" onClick={() => { setModalError(""); setCustomerModal(true); }} title="Добавить заказчика по ИНН">
                    <Plus size={16} />
                  </Button>
                  )}
                </div>
                {!isPlatform && (
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Select
                    label="Контактное лицо"
                    options={[
                      { value: "", label: form.carrierCustomerId ? "— выберите контакт —" : "Сначала выберите заказчика" },
                      ...(selectedCustomer?.contacts || []).map((c) => ({
                        value: c.id,
                        label: `${c.fullName}${c.phone ? ` · ${c.phone}` : ""}`,
                      })),
                    ]}
                    value={
                      selectedCustomer?.contacts.find((c) => c.fullName === form.customerContactName)?.id || ""
                    }
                    onChange={(e) => onContactSelect(e.target.value)}
                    disabled={!form.carrierCustomerId}
                  />
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!form.carrierCustomerId}
                    onClick={() => { setModalError(""); setContactModal(true); }}
                    title="Добавить контакт"
                  >
                    <Plus size={16} />
                  </Button>
                </div>
                )}
                <div className="grid gap-3 sm:grid-cols-2">
                  {!isPlatform && (
                    <>
                  <Input
                    label="Телефон"
                    value={form.customerContactPhone}
                    onChange={(e) => setField("customerContactPhone", maskPhoneInput(e.target.value))}
                  />
                  <Input
                    label="E-mail"
                    type="email"
                    value={form.customerContactEmail}
                    onChange={(e) => setField("customerContactEmail", e.target.value)}
                  />
                    </>
                  )}
                  <Input
                    label={isPlatform ? "Ставка РУСИНВЕСТ" : "Сумма *"}
                    inputMode="decimal"
                    value={form.ratePrice}
                    onChange={(e) => setField("ratePrice", e.target.value.replace(/[^\d.,]/g, "").replace(",", "."))}
                    required={!isPlatform}
                    disabled={isPlatform}
                  />
                  {!isPlatform && (
                    <>
                  <Select
                    label="Форма оплаты"
                    options={[...PAYMENT_FORM_OPTIONS]}
                    value={form.paymentForm}
                    onChange={(e) => setField("paymentForm", e.target.value)}
                  />
                  <div className="grid gap-3 sm:col-span-2 sm:grid-cols-[minmax(0,7fr)_minmax(168px,3fr)]">
                    <Select
                      label="Условия оплаты *"
                      options={[...PAYMENT_CONDITION_OPTIONS]}
                      value={form.paymentConditions}
                      onChange={(e) => setField("paymentConditions", e.target.value)}
                    />
                    <div className="space-y-1.5">
                      <label
                        htmlFor="deferred-payment"
                        className="block whitespace-nowrap text-xs font-medium text-foreground/80"
                      >
                        Отсрочка
                      </label>
                      <div className="relative">
                        <input
                          id="deferred-payment"
                          inputMode="numeric"
                          placeholder="0"
                          value={form.deferredPayment}
                          onChange={(e) => setField("deferredPayment", e.target.value.replace(/[^\d]/g, ""))}
                          className="w-full rounded-xl border border-border bg-surface py-2.5 pl-4 pr-[52px] text-sm text-foreground shadow-sm transition-all placeholder:text-muted-foreground/60 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/15"
                        />
                        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                          дней
                        </span>
                      </div>
                      {(!form.deferredPayment.trim() || Number(form.deferredPayment) === 0) && (
                        <p className="text-xs text-muted-foreground">Без отсрочки</p>
                      )}
                    </div>
                  </div>
                    </>
                  )}
                </div>
              </div>
            </Card>

            <Card compact title={<SectionTitle index={2}>Организация и экипаж</SectionTitle>}>
              <div className="space-y-3">
                <Input label="Моя организация" value={initial?.myOrganization || "—"} disabled />
                <div className="flex items-end gap-2">
                  <div className="min-w-0 flex-1">
                    <Select
                    label="Водитель *"
                    options={[{ value: "", label: "—" }, ...driverList.map((d) => ({ value: d.id, label: d.label }))]}
                    value={form.assignedDriverId}
                    onChange={(e) => onDriverChange(e.target.value)}
                  />
                  </div>
                  <Button type="button" variant="secondary" onClick={() => { setModalError(""); setDriverModal(true); }} title="Добавить водителя">
                    <Plus size={16} />
                  </Button>
                </div>
                <Input label="Телефон водителя" value={driverPhone ? maskPhoneInput(driverPhone) : "—"} disabled />
                <div className="grid gap-3 lg:grid-cols-3">
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Select
                        label="Тягач *"
                        options={[
                          { value: "", label: "—" },
                          ...truckList.map((v) => ({
                            value: v.id,
                            label: v.operationBan
                              ? `${v.label} — запрет эксплуатации${v.operationBanProblem ? ` (${v.operationBanProblem.number})` : ""}`
                              : v.label,
                          })),
                        ]}
                        value={form.assignedVehicleId}
                        onChange={(e) => onTruckChange(e.target.value)}
                      />
                    </div>
                    <Button type="button" variant="secondary" onClick={() => { setModalError(""); setTruckModal(true); }} title="Добавить тягач">
                      <Plus size={16} />
                    </Button>
                  </div>
                  {truckList.find((t) => t.id === form.assignedVehicleId)?.operationBan && (
                    <p className="text-sm text-red-600">
                      Тягач нельзя назначить на новый рейс: запрет эксплуатации
                      {truckList.find((t) => t.id === form.assignedVehicleId)?.operationBanProblem ? (
                        <>
                          {" "}
                          по проблеме{" "}
                          <Link
                            className="font-semibold underline"
                            href={`/carrier/fleet/maintenance?id=${truckList.find((t) => t.id === form.assignedVehicleId)?.operationBanProblem?.id}`}
                          >
                            {truckList.find((t) => t.id === form.assignedVehicleId)?.operationBanProblem?.number}
                          </Link>
                        </>
                      ) : null}
                      .
                    </p>
                  )}
                  <div className="flex items-end gap-2">
                    <div className="min-w-0 flex-1">
                      <Select
                        label="Прицеп *"
                        options={[{ value: "", label: "—" }, ...trailerList.map((v) => ({ value: v.id, label: v.label }))]}
                        value={form.assignedTrailerId}
                        onChange={(e) => setField("assignedTrailerId", e.target.value)}
                      />
                    </div>
                    <Button type="button" variant="secondary" onClick={() => { setModalError(""); setTrailerModal(true); }} title="Добавить прицеп">
                      <Plus size={16} />
                    </Button>
                  </div>
                  <div className="space-y-2">
                    <label className="flex h-10 items-center gap-2 text-sm mt-6">
                      <input
                        type="checkbox"
                        checked={secondDriver}
                        onChange={(e) => {
                          markDirty();
                          setSecondDriver(e.target.checked);
                          if (!e.target.checked) setForm((prev) => ({ ...prev, assignedDriver2Id: "" }));
                        }}
                        className="rounded border-border"
                      />
                      Второй водитель
                    </label>
                    {secondDriver && (
                      <Select
                        label="Второй водитель"
                        options={[
                          { value: "", label: "—" },
                          ...driverList
                            .filter((d) => d.id !== form.assignedDriverId)
                            .map((d) => ({ value: d.id, label: d.label })),
                        ]}
                        value={form.assignedDriver2Id}
                        onChange={(e) => setField("assignedDriver2Id", e.target.value)}
                      />
                    )}
                  </div>
                </div>
              </div>
            </Card>
          </div>

          <Card
            compact
            title={<SectionTitle index={3}>Места погрузки и выгрузки</SectionTitle>}
            action={
              <div className="flex gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={addPoint}>
                  <Plus size={14} className="mr-1" /> Добавить
                </Button>
                <Button type="button" size="sm" variant="secondary" onClick={copyPoint}>
                  <Copy size={14} className="mr-1" /> Скопировать
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={removePoint}>
                  <Trash2 size={14} className="mr-1" /> Удалить
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => movePoint(selectedRouteIdx, -1)} title="Поднять выбранную точку">
                  <ChevronUp size={14} className="mr-1" /> Выше
                </Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => movePoint(selectedRouteIdx, 1)} title="Опустить выбранную точку">
                  <ChevronDown size={14} className="mr-1" /> Ниже
                </Button>
              </div>
            }
          >
            <p className="mb-3 text-xs text-muted-foreground">
              Данные контейнера и груза вводятся один раз и автоматически подставляются в связанные точки маршрута.
              Тип и номер контейнера переносятся во все точки, включая возврат порожнего. Вес и наименование груза —
              только в точки движения гружёного контейнера.
            </p>
            <OwnOrderRouteTable
              points={routePoints}
              selectedIndex={selectedRouteIdx}
              onSelect={setSelectedRouteIdx}
              onChange={updatePoint}
              direction={form.orderDirection}
            />
          </Card>

          <CollapsibleRouteMap
            points={routePoints}
            fallbackKm={plannedKm}
            plannedKm={plannedKm}
            actualKm={actualKm}
            fuelCost={form.fuelCostEstimate}
            platonCost={form.platonCost}
            avtodorCost={form.avtodorCost}
            tripId={tripId}
            orderId={orderId}
            vehicleId={form.assignedVehicleId}
            onSelectCosts={(sel) => {
              markDirty();
              setForm((prev) => ({
                ...prev,
                fuelCostEstimate: sel.fuelCost != null ? String(Math.round(sel.fuelCost)) : prev.fuelCostEstimate,
                platonCost:
                  sel.platonQuality === "NOT_APPLICABLE"
                    ? ""
                    : sel.platonCost != null
                      ? String(Math.round(sel.platonCost))
                      : prev.platonCost,
                avtodorCost:
                  sel.avtodorQuality === "NOT_APPLICABLE" ||
                  (sel.avtodorQuality === "NEEDS_REVIEW" && sel.avtodorCost == null)
                    ? ""
                    : sel.avtodorCost != null
                      ? String(Math.round(sel.avtodorCost))
                      : prev.avtodorCost,
              }));
            }}
          />

          <OrderParticipantsBlock
            value={participants}
            onChange={(next) => {
              markDirty();
              setParticipants(next);
            }}
            customer={partyFromCustomer({
              name: selectedCustomer?.name || form.externalCustomerName,
              inn: selectedCustomer?.inn || form.externalCustomerInn,
              address: selectedCustomer?.address,
              contact: form.customerContactName,
              phone: form.customerContactPhone || form.externalCustomerPhone,
            })}
            carrierName={initial?.myOrganization || ""}
            carrierInn={initial?.myOrganizationInn || ""}
            carrierPhone={initial?.myOrganizationPhone || ""}
            driverName={driverList.find((d) => d.id === form.assignedDriverId)?.label || ""}
            driverPhone={driverPhone ? maskPhoneInput(driverPhone) : ""}
            driverInn={driverList.find((d) => d.id === form.assignedDriverId)?.inn || ""}
            driverLicense={driverList.find((d) => d.id === form.assignedDriverId)?.licenseNumber || ""}
            truckLabel={truckList.find((t) => t.id === form.assignedVehicleId)?.label || ""}
            truckVin={truckList.find((t) => t.id === form.assignedVehicleId)?.vin || ""}
            trailerLabel={trailerList.find((t) => t.id === form.assignedTrailerId)?.label || ""}
            trailerVin={trailerList.find((t) => t.id === form.assignedTrailerId)?.vin || ""}
            cargoName={routePoints.find((p) => p.cargoName)?.cargoName || ""}
            hasPickup={routePoints.some((p) => (p.city || p.address) && ["port_issue", "loading", "empty_pickup"].includes(p.pointType))}
            hasDropoff={routePoints.some((p) => (p.city || p.address) && ["unloading", "port_drop", "empty_return"].includes(p.pointType))}
          />

          <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-2">
            <Select
              label="Статус перевозки"
              className="py-1.5"
              options={[...TRANSPORT_STATUS_OPTIONS]}
              value={form.transportStatus}
              onChange={(e) => setField("transportStatus", e.target.value)}
            />
            <Input
              label="Комментарий"
              className="py-1.5"
              value={form.specialRequirements}
              onChange={(e) => setField("specialRequirements", e.target.value)}
            />
          </div>
        </div>
      )}

      {tab === "timeline" && (
        <Card compact title="Хронология">
          {Array.isArray(events) &&
          events.filter((e) => (e as { eventType?: string }).eventType !== "location_update").length > 0 ? (
            <TripTimeline events={events as never} />
          ) : (
            <p className="text-sm text-muted-foreground">События появятся по ходу рейса</p>
          )}
        </Card>
      )}

      {tab === "trip-money" && (
        tripId ? (
          <TripMoneyPage role="carrier_owner" initialTripId={tripId} embedded />
        ) : (
          <Card compact title="Деньги на рейс">
            <p className="text-sm text-muted-foreground">Сначала сохраните заявку — после этого можно запросить оплату расходов у РУСИНВЕСТ.</p>
          </Card>
        )
      )}

      {tab === "epd" && (
        <TripEpdPanel
          tripId={tripId}
          prefill={{
            orderNumber: internalNumber || initial?.orderNumber || "",
            organization: initial?.myOrganization || "",
            customerName: form.externalCustomerName,
            customerInn: form.externalCustomerInn,
            driverName: driverList.find((d) => d.id === form.assignedDriverId)?.label || "",
            driverPhone: driverPhone ? maskPhoneInput(driverPhone) : "",
            driverInn: driverList.find((d) => d.id === form.assignedDriverId)?.inn || "",
            driverLicense: driverList.find((d) => d.id === form.assignedDriverId)?.licenseNumber || "",
            truckLabel: truckList.find((t) => t.id === form.assignedVehicleId)?.label || "",
            trailerLabel: trailerList.find((t) => t.id === form.assignedTrailerId)?.label || "",
            truckVin: truckList.find((t) => t.id === form.assignedVehicleId)?.vin || "",
            trailerVin: trailerList.find((t) => t.id === form.assignedTrailerId)?.vin || "",
            carrierInn: initial?.myOrganizationInn || "",
            cargoName: routePoints.find((p) => p.cargoName)?.cargoName || "",
            hasPickup: routePoints.some((p) => (p.city || p.address) && ["port_issue", "loading", "empty_pickup"].includes(p.pointType)),
            hasDropoff: routePoints.some((p) => (p.city || p.address) && ["unloading", "port_drop", "empty_return"].includes(p.pointType)),
            participants,
            routePoints: routePoints.map((p) => ({
              pointType: p.pointType,
              city: p.city,
              address: p.address,
              plannedDate: p.plannedDate,
              timeFrom: p.timeFrom,
              timeTo: p.timeTo,
              cargoName: p.cargoName,
              weightTons: p.weightTons,
              containerType: p.containerType,
              containerNumber: p.extras,
            })),
          }}
        />
      )}

      {tab === "docs" && (
        <Card>
          {!tripId || !orderId ? (
            <p className="text-sm text-muted-foreground">
              Сначала сохраните заявку — затем можно загружать документы.
            </p>
          ) : (
            <TripDocumentsPanel
              tripId={tripId}
              orderId={orderId}
              mode={isPlatform ? "platform" : "internal"}
              linkedPlatformOrderId={form.linkedPlatformOrderId || null}
              requiredTypes={requiredDocsForOrder({
                orderSource: source,
                linkedPlatformOrderId: form.linkedPlatformOrderId,
                requiredDocumentTypes: requiredDocTypes,
              })}
              onRequiredChange={(types) => {
                markDirty();
                setRequiredDocTypes(types);
              }}
              onLinked={(id) => setField("linkedPlatformOrderId", id)}
            />
          )}
        </Card>
      )}

      {tab === "settlements" && (
        <OwnOrderSettlements
          tripId={tripId}
          rateAmount={Number(form.ratePrice) || 0}
          customerName={form.externalCustomerName}
          customerEmail={form.customerContactEmail}
          clientDueDate={form.clientDueDate}
          clientPaidAt={form.clientPaidAt}
          paymentForm={form.paymentForm}
          containerNumber={containerNumber}
          source={source}
          onDueDateChange={(v) => setField("clientDueDate", v)}
          onPaidAtChange={(v) => setField("clientPaidAt", v)}
        />
      )}

      {tab === "economy" && (
        <Card
          title="Экономика рейса"
          action={
            <Button type="button" size="sm" variant="secondary" disabled={economyLoading} onClick={pullEconomy}>
              {economyLoading ? "Загрузка…" : "Подтянуть расходы"}
            </Button>
          }
        >
          <div className="mb-4 grid gap-3 sm:grid-cols-3">
            {[
              { label: "Выручка", plan: revenue, tone: "text-foreground" },
              { label: "Расходы", plan: costs, tone: "text-amber-700" },
              { label: "Маржа", plan: margin, tone: margin >= 0 ? "text-emerald-600" : "text-red-600" },
            ].map((card) => (
              <div key={card.label} className="rounded-xl border border-border bg-surface-hover p-3">
                <div className="text-xs text-muted-foreground">{card.label}</div>
                <div className={`mt-1 text-lg font-semibold ${card.tone}`}>{formatCurrency(card.plan)}</div>
                <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                  <div>
                    План
                    <div className="font-medium text-foreground">{formatCurrency(card.plan)}</div>
                  </div>
                  <div>
                    Факт
                    <div className="font-medium text-foreground">—</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <TripExpensePhotoCards
            values={{
              fuelCostEstimate: form.fuelCostEstimate,
              platonCost: form.platonCost,
              avtodorCost: form.avtodorCost,
              perDiemCost: form.perDiemCost,
              driverPayment: form.driverPayment,
              repairCost: form.repairCost,
              extraCosts: form.extraCosts,
            }}
            onChange={(key: TripExpenseFieldKey, value) => setField(key, value)}
          />
          <TripEconomyIntegrationsBanner className="mt-4" />
        </Card>
      )}

      {error && <p className="text-sm text-red-500">{error}</p>}
      {savedNotice && !error && <p className="text-sm text-emerald-600">{savedNotice}</p>}
    </form>

      <DialogModal
        open={customerModal}
        onClose={() => setCustomerModal(false)}
        title="Добавить заказчика по ИНН"
        width={420}
      >
        <div className="space-y-3">
          <Input label="ИНН *" value={newInn} onChange={(e) => setNewInn(maskInn(e.target.value))} />
          <p className="text-xs text-muted-foreground">
            Реквизиты подтянутся автоматически и заказчик сохранится в вашей учётной записи.
          </p>
          {modalError && <p className="text-sm text-red-500">{modalError}</p>}
          <Button type="button" onClick={saveCustomerByInn} disabled={innLoading}>
            {innLoading ? "Поиск…" : "Сохранить заказчика"}
          </Button>
        </div>
      </DialogModal>

      <ResizableModal
        open={contactModal}
        onClose={() => setContactModal(false)}
        title="Контактное лицо"
        storageKey="carrier-contact-modal"
      >
        <div className="space-y-3 p-1">
          <Input
            label="ФИО *"
            value={newContact.fullName}
            onChange={(e) => setNewContact((p) => ({ ...p, fullName: e.target.value }))}
          />
          <Input
            label="Телефон"
            value={newContact.phone}
            onChange={(e) => setNewContact((p) => ({ ...p, phone: maskPhoneInput(e.target.value) }))}
          />
          <Input
            label="Почта"
            value={newContact.email}
            onChange={(e) => setNewContact((p) => ({ ...p, email: e.target.value }))}
          />
          <Button type="button" onClick={saveContact}>
            Добавить контакт
          </Button>
          {modalError && <p className="text-sm text-red-500">{modalError}</p>}
        </div>
      </ResizableModal>

      <ResizableModal
        open={driverModal}
        onClose={() => setDriverModal(false)}
        title="Добавить водителя"
        storageKey="own-order-driver-quick"
      >
        <div className="space-y-3 p-1">
          <Input label="Фамилия *" value={newDriver.lastName} onChange={(e) => setNewDriver((p) => ({ ...p, lastName: e.target.value }))} />
          <Input label="Имя *" value={newDriver.firstName} onChange={(e) => setNewDriver((p) => ({ ...p, firstName: e.target.value }))} />
          <Input label="Отчество" value={newDriver.middleName} onChange={(e) => setNewDriver((p) => ({ ...p, middleName: e.target.value }))} />
          <Input
            label="Телефон *"
            value={newDriver.phone}
            onChange={(e) => setNewDriver((p) => ({ ...p, phone: maskPhoneInput(e.target.value) }))}
          />
          <Button type="button" onClick={saveQuickDriver} disabled={quickLoading}>
            {quickLoading ? "Сохранение…" : "Сохранить и подставить"}
          </Button>
          {modalError && <p className="text-sm text-red-500">{modalError}</p>}
        </div>
      </ResizableModal>

      <ResizableModal
        open={truckModal}
        onClose={() => setTruckModal(false)}
        title="Добавить тягач"
        storageKey="own-order-truck-quick"
      >
        <div className="space-y-3 p-1">
          <Input label="Марка" value={newTruck.make} onChange={(e) => setNewTruck((p) => ({ ...p, make: e.target.value }))} />
          <Input label="Модель" value={newTruck.model} onChange={(e) => setNewTruck((p) => ({ ...p, model: e.target.value }))} />
          <Input
            label="Госномер *"
            value={newTruck.truckNumber}
            onChange={(e) => setNewTruck((p) => ({ ...p, truckNumber: maskPlateRu(e.target.value) }))}
          />
          <Button type="button" onClick={() => saveQuickVehicle("truck")} disabled={quickLoading}>
            {quickLoading ? "Сохранение…" : "Сохранить и подставить"}
          </Button>
          {modalError && <p className="text-sm text-red-500">{modalError}</p>}
        </div>
      </ResizableModal>

      <ResizableModal
        open={trailerModal}
        onClose={() => setTrailerModal(false)}
        title="Добавить прицеп"
        storageKey="own-order-trailer-quick"
      >
        <div className="space-y-3 p-1">
          <Input label="Марка" value={newTrailer.make} onChange={(e) => setNewTrailer((p) => ({ ...p, make: e.target.value }))} />
          <Input label="Модель" value={newTrailer.model} onChange={(e) => setNewTrailer((p) => ({ ...p, model: e.target.value }))} />
          <Input
            label="Госномер *"
            value={newTrailer.truckNumber}
            onChange={(e) => setNewTrailer((p) => ({ ...p, truckNumber: maskTrailerPlateRu(e.target.value) }))}
          />
          <Button type="button" onClick={() => saveQuickVehicle("trailer")} disabled={quickLoading}>
            {quickLoading ? "Сохранение…" : "Сохранить и подставить"}
          </Button>
          {modalError && <p className="text-sm text-red-500">{modalError}</p>}
        </div>
      </ResizableModal>
    </>
  );
}
