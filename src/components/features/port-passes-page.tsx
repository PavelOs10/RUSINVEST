"use client";

import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  Download,
  FileSpreadsheet,
  Flag,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Ticket,
  Truck,
  User,
  Wallet,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, Input, Select, Tabs, Textarea } from "@/components/ui";
import { DateInput } from "@/components/ui/date-input";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { cn, formatCurrency, formatDate, formatDateTime } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  MKAD_OBJECTS,
  PORT_OBJECTS,
  PORT_PASS_OBJECT_TYPES,
  PORT_PASS_PAYMENT_STATUSES,
  PORT_PASS_PERIOD_PRESETS,
  PORT_PASS_REFUND_SCENARIOS,
  PORT_PASS_STATUSES,
  PORT_PASS_TYPES,
  addDaysIso,
  catalogPrice,
  daysUntil,
  nextPassAction,
  objectTypeLabel,
  objectsForPassType,
  passObjectLabel,
  passPaymentLabel,
  passStatusLabel,
  passTypeLabel,
  remainingLabel,
  remainingTone,
  todayIso,
} from "@/lib/port-pass-options";

type DocCheck = {
  key: string;
  label: string;
  entity: string;
  ready: boolean;
  state: "ready" | "expiring" | "expired" | "missing";
  detail: string;
};

type Pass = {
  id: string;
  passNumber: string;
  passType: string;
  portObject: string | null;
  objectType: string;
  objectLabel: string;
  validFrom: string;
  validTo: string;
  amount: number | null;
  amountPaid: number | null;
  remaining: number | null;
  paymentStatus: string;
  status: string;
  cancelReason: string | null;
  rejectReason: string | null;
  refundScenario: string | null;
  issuedAt: string | null;
  createdAt: string;
  expired: boolean;
  expiring: boolean;
  daysLeft?: number | null;
  tripId: string | null;
  tripNumber: string | null;
  driverId: string | null;
  vehicleId: string | null;
  trailerId: string | null;
  passFileJson: { fileName: string; filePath: string } | null;
  filesJson: Array<{ id?: string; kind?: string; fileName: string; filePath: string }> | null;
  docsReady: number | null;
  docsTotal: number | null;
  docs?: DocCheck[];
  duplicateOf?: { id: string; passNumber: string } | null;
  driver: {
    id: string;
    fullName: string;
    phone?: string | null;
    licenseNumber?: string | null;
    identityDocuments?: Array<{ documentType: string; series?: string | null; number: string }>;
  } | null;
  vehicle: {
    id: string;
    truckNumber: string;
    displayName: string | null;
    vin: string | null;
    makeModel: string | null;
    stsSeries?: string | null;
    stsNumber?: string | null;
  } | null;
  trailer: { id: string; truckNumber: string; trailerNumber: string | null; displayName: string | null } | null;
  trip: { id: string; order?: { orderNumber?: string | null } | null } | null;
  company?: { companyName: string };
  statusLog: Array<{ id: string; status: string; event: string; createdAt: string; createdBy: string | null }>;
  comments: Array<{ id: string; authorName: string; authorRole: string; text: string; createdAt: string; fileJson?: { fileName: string; filePath: string } | null }>;
  payments: Array<{ id: string; amount: number; refundAmount: number | null; method: string | null; operationRef: string | null; note: string | null; createdAt: string }>;
};

type Kpi = { active: number; expiring: number; needsDocs: number; ready: number; history: number };
type KpiQuick = "" | "active" | "expiring" | "needsDocs" | "ready";

type Ctx = {
  vehicles: Array<{
    id: string;
    truckNumber: string;
    displayName: string | null;
    vin: string | null;
    makeModel: string | null;
    stsSeries?: string | null;
    stsNumber?: string | null;
    assignedTrailerId: string | null;
    driver: { id: string; fullName: string } | null;
    assignedTrailer: { id: string; truckNumber: string; trailerNumber: string | null } | null;
  }>;
  trailers: Array<{ id: string; truckNumber: string; trailerNumber: string | null; displayName: string | null; stsSeries?: string | null; stsNumber?: string | null }>;
  drivers: Array<{
    id: string;
    fullName: string;
    phone: string;
    licenseNumber: string | null;
    assignedVehicleId: string | null;
    passport?: string | null;
  }>;
  trips: Array<{ id: string; label: string; assignedVehicleId: string | null; assignedDriverId: string | null; needsPass: boolean }>;
  suggested: { driverId: string | null; vehicleId: string | null; trailerId: string | null; tripId: string | null; objectType: string; passType: string };
  docs: DocCheck[];
  price: number | null;
  duplicate: { id: string; passNumber: string } | null;
  nominalAvailable: number;
  isDriver: boolean;
};

const emptyForm = {
  passType: "port",
  portObject: "nutep",
  objectType: "truck_trailer",
  driverId: "",
  vehicleId: "",
  trailerId: "",
  tripId: "",
  validFrom: "",
  validTo: "",
  objectLabel: "",
  confirmDuplicate: false,
  repeatedFromId: "",
};

function plate(v?: string | null) {
  return v ? maskPlateRu(v) : "—";
}

function displayObject(p: Pick<Pass, "passType" | "portObject" | "objectLabel">) {
  const named = passObjectLabel(p.passType, p.portObject);
  if (named && named !== "—") return named;
  if (p.passType === "mkad") return "МКАД";
  if (p.passType === "port") return "Порт";
  return p.objectLabel || "—";
}

function FilterSlot({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("w-[132px] shrink-0", className)}>{children}</div>;
}

function paymentBadge(status: string) {
  if (status === "paid") return "paid";
  if (status === "partial") return "partial";
  if (status === "refunded" || status === "refund") return "refunded";
  return "unpaid";
}

function statusBadge(status: string) {
  if (status === "done") return "done";
  if (status === "needs_docs") return "needs_docs";
  if (status === "in_progress") return "in_progress";
  if (status === "rejected") return "rejected";
  if (status === "cancelled") return "cancelled";
  return "draft";
}

export function PortPassesPage({ admin = false }: { admin?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<Pass[] | null>(null);
  const [kpi, setKpi] = useState<Kpi | null>(null);
  const [kpiError, setKpiError] = useState(false);
  const [ctx, setCtx] = useState<Ctx | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(searchParams.get("id"));
  const [tab, setTab] = useState(searchParams.get("tab") || "active");
  const [kpiQuick, setKpiQuick] = useState<KpiQuick>(
    (searchParams.get("kpi") as KpiQuick) || ""
  );
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [passType, setPassType] = useState("");
  const [portObject, setPortObject] = useState("");
  const [status, setStatus] = useState("");
  const [paymentStatus, setPaymentStatus] = useState("");
  const [validity, setValidity] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [filterDriverId, setFilterDriverId] = useState("");
  const [filterVehicleId, setFilterVehicleId] = useState("");
  const [expiringDays, setExpiringDays] = useState(searchParams.get("expiringDays") || "");
  const [wizardOpen, setWizardOpen] = useState(searchParams.get("order") === "1");
  const [step, setStep] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [wizardDocs, setWizardDocs] = useState<DocCheck[]>([]);
  const [wizardPrice, setWizardPrice] = useState<number | null>(null);
  const [wizardDup, setWizardDup] = useState<{ id: string; passNumber: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [refundScenario, setRefundScenario] = useState("none");
  const [comment, setComment] = useState("");
  const [commentFile, setCommentFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [refundAmount, setRefundAmount] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [cardTab, setCardTab] = useState<"overview" | "docs" | "history" | "comments">("overview");

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchInput), 300);
    return () => clearTimeout(t);
  }, [searchInput]);

  const qs = useCallback(() => {
    const p = new URLSearchParams();
    if (admin) p.set("admin", "1");
    if (kpiQuick === "expiring") {
      p.set("expiringDays", expiringDays || "30");
    } else {
      if (tab) p.set("tab", tab);
      if (expiringDays) p.set("expiringDays", expiringDays);
    }
    if (kpiQuick) p.set("kpi", kpiQuick);
    if (search.trim()) p.set("search", search.trim());
    if (passType) p.set("passType", passType);
    if (portObject) p.set("portObject", portObject);
    if (kpiQuick === "needsDocs") p.set("needsDocs", "1");
    else if (status) p.set("status", status);
    if (paymentStatus) p.set("paymentStatus", paymentStatus);
    if (validity) p.set("validity", validity);
    if (from) p.set("from", from);
    if (to) p.set("to", to);
    if (filterDriverId) p.set("driverId", filterDriverId);
    if (filterVehicleId) p.set("vehicleId", filterVehicleId);
    return p;
  }, [admin, tab, search, passType, portObject, status, paymentStatus, validity, from, to, filterDriverId, filterVehicleId, expiringDays, kpiQuick]);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/port-passes?${qs()}`);
      const json = await res.json();
      if (!res.ok) {
        setKpiError(true);
        setItems([]);
        return;
      }
      setKpiError(false);
      setItems(json.passes || []);
      if (json.kpi) setKpi({ history: 0, ...json.kpi });
    } catch {
      setKpiError(true);
      setItems([]);
    }
  }, [qs]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const p = new URLSearchParams();
    if (searchParams.get("tripId")) p.set("tripId", searchParams.get("tripId")!);
    if (searchParams.get("vehicleId")) p.set("vehicleId", searchParams.get("vehicleId")!);
    if (searchParams.get("driverId")) p.set("driverId", searchParams.get("driverId")!);
    fetch(`/api/port-passes/context?${p}`)
      .then((r) => r.json())
      .then((j) => {
        setCtx(j);
        if (searchParams.get("order") === "1" && j.suggested) {
          setForm((f) => ({
            ...f,
            driverId: searchParams.get("driverId") || j.suggested.driverId || "",
            vehicleId: searchParams.get("vehicleId") || j.suggested.vehicleId || "",
            trailerId: j.suggested.trailerId || "",
            tripId: searchParams.get("tripId") || j.suggested.tripId || "",
            objectType: j.suggested.objectType || f.objectType,
            passType: j.suggested.passType || f.passType,
          }));
        }
      })
      .catch(() => undefined);
  }, [searchParams]);

  useEffect(() => {
    if (!items?.length) return;
    if (selectedId && items.some((p) => p.id === selectedId)) return;
    setSelectedId(items[0].id);
  }, [items, selectedId]);

  const selected = useMemo(() => items?.find((p) => p.id === selectedId) || null, [items, selectedId]);

  async function refreshSelected() {
    if (!selectedId) return load();
    const res = await fetch(`/api/port-passes/${selectedId}`);
    const json = await res.json();
    if (res.ok && json.pass) {
      setItems((prev) => (prev || []).map((p) => (p.id === json.pass.id ? json.pass : p)));
    }
    load();
  }

  async function patch(id: string, body: Record<string, unknown>) {
    setBusy(true);
    const res = await fetch(`/api/port-passes/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const json = await res.json();
    setBusy(false);
    if (!res.ok) {
      alert(json.error || "Ошибка");
      return false;
    }
    await refreshSelected();
    return true;
  }

  function openWizard(prefill?: Partial<typeof emptyForm>) {
    setForm({ ...emptyForm, ...prefill, validFrom: todayIso(), validTo: addDaysIso(todayIso(), 30) });
    setStep(0);
    setFormError(null);
    setWizardDup(null);
    setWizardOpen(true);
  }

  function repeat(p: Pass) {
    const activeDup = (items || []).find(
      (x) =>
        x.id !== p.id &&
        ["draft", "in_progress", "needs_docs"].includes(x.status) &&
        x.passType === p.passType &&
        (x.portObject || "") === (p.portObject || "") &&
        ((p.vehicleId && x.vehicleId === p.vehicleId) || (p.driverId && x.driverId === p.driverId))
    );
    if (activeDup) {
      alert(`Уже есть активная заявка ${activeDup.passNumber}. Не создаём дубль.`);
      setSelectedId(activeDup.id);
      return;
    }
    if (p.status === "in_progress") {
      const ok = window.confirm("Заявка ещё в работе. Создать повторный заказ?");
      if (!ok) return;
    }
    openWizard({
      passType: p.passType,
      portObject: p.portObject || (p.passType === "mkad" ? "mkad" : "nutep"),
      objectType: p.objectType,
      driverId: p.driverId || "",
      vehicleId: p.vehicleId || "",
      trailerId: p.trailerId || "",
      tripId: "",
      repeatedFromId: p.id,
    });
  }

  async function refreshWizardDocs(next = form) {
    const p = new URLSearchParams();
    if (next.vehicleId) p.set("vehicleId", next.vehicleId);
    if (next.driverId) p.set("driverId", next.driverId);
    if (next.trailerId) p.set("trailerId", next.trailerId);
    if (next.tripId) p.set("tripId", next.tripId);
    p.set("passType", next.passType);
    p.set("objectType", next.objectType);
    if (next.portObject) p.set("portObject", next.portObject);
    const res = await fetch(`/api/port-passes/context?${p}`);
    const json = await res.json();
    if (res.ok) {
      setWizardDocs(json.docs || []);
      setWizardPrice(json.price ?? catalogPrice(next.passType, next.portObject));
      setWizardDup(json.duplicate || null);
      if (json.suggested?.trailerId && !next.trailerId) {
        setForm((f) => ({ ...f, trailerId: json.suggested.trailerId }));
      }
    }
  }

  async function submitWizard(asDraft = false) {
    setFormError(null);
    setSaving(true);
    const res = await fetch("/api/port-passes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...form,
        status: asDraft ? "draft" : undefined,
        confirmDuplicate: form.confirmDuplicate || Boolean(wizardDup),
      }),
    });
    const json = await res.json();
    setSaving(false);
    if (res.status === 409 && json.duplicate) {
      setWizardDup(json.duplicate);
      setForm((f) => ({ ...f, confirmDuplicate: true }));
      setFormError("Похожий действующий пропуск уже есть. Нажмите ещё раз, чтобы создать заявку.");
      return;
    }
    if (!res.ok) {
      setFormError(json.error || "Не удалось создать заявку");
      return;
    }
    setWizardOpen(false);
    setSelectedId(json.pass.id);
    load();
  }

  async function sendComment() {
    if (!selected || (!comment.trim() && !commentFile)) return;
    if (commentFile) {
      const fd = new FormData();
      fd.append("file", commentFile);
      fd.append("kind", "comment");
      fd.append("text", comment.trim() || commentFile.name);
      const res = await fetch(`/api/port-passes/${selected.id}/files`, { method: "POST", body: fd });
      if (!res.ok) alert((await res.json()).error || "Не удалось отправить");
      else {
        setComment("");
        setCommentFile(null);
        await refreshSelected();
      }
      return;
    }
    await patch(selected.id, { comment });
    setComment("");
  }

  async function uploadExtra(passId: string, file: File, kind: string, saveToProfile = true) {
    if (kind === "sts" || kind === "trailer_sts") {
      saveToProfile = window.confirm("Сохранить этот СТС в карточке ТС?");
    }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("kind", kind === "pass" ? "pass" : "extra");
    fd.append("docKey", kind);
    if (saveToProfile) fd.append("saveToProfile", "1");
    const res = await fetch(`/api/port-passes/${passId}/files`, { method: "POST", body: fd });
    if (!res.ok) alert((await res.json()).error || "Не удалось загрузить");
    else await refreshSelected();
  }

  async function uploadWizardDoc(docKey: string, file: File) {
    const map: Record<string, { entityType: string; entityId: string; documentType: string; copyKind: string }> = {
      passport: { entityType: "company", entityId: form.driverId, documentType: "identity_scan", copyKind: "passport" },
      license: { entityType: "company", entityId: form.driverId, documentType: "identity_scan", copyKind: "license" },
      sts: { entityType: "vehicle", entityId: form.vehicleId, documentType: "vehicle_sts", copyKind: "sts" },
      trailer_sts: { entityType: "vehicle", entityId: form.trailerId, documentType: "vehicle_sts", copyKind: "trailer_sts" },
      poa: { entityType: "company", entityId: form.driverId, documentType: "power_of_attorney", copyKind: "poa" },
    };
    const spec = map[docKey];
    if (!spec?.entityId) {
      alert("Сначала выберите водителя или ТС");
      return;
    }
    if (docKey === "sts" || docKey === "trailer_sts") {
      const ok = window.confirm("Сохранить этот СТС в карточке ТС?");
      if (!ok) return;
    }
    const fd = new FormData();
    fd.append("file", file);
    fd.append("entityType", spec.entityType);
    fd.append("entityId", spec.entityId);
    fd.append("documentType", spec.documentType);
    fd.append("copyKind", spec.copyKind);
    fd.append("title", docKey);
    const res = await fetch("/api/documents", { method: "POST", body: fd });
    if (!res.ok) alert((await res.json()).error || "Не удалось загрузить документ");
    else await refreshWizardDocs();
  }

  function exportList(format: "xlsx" | "csv") {
    window.location.href = `/api/port-passes/export?${qs()}&format=${format}`;
  }

  const objects = objectsForPassType(passType || "port");
  const totalKnown = (kpi?.active || 0) + (kpi?.ready || 0) + (kpi?.history || 0);
  const hasAnyPasses = totalKnown > 0 || (items || []).length > 0;
  const filtersOn = Boolean(
    search || passType || portObject || status || paymentStatus || validity || from || to || filterDriverId || filterVehicleId || kpiQuick || expiringDays
  );
  const loadingKpi = items === null && !kpi;

  function applyKpi(next: KpiQuick) {
    if (kpiQuick === next) {
      setKpiQuick("");
      setExpiringDays("");
      if (next === "needsDocs") setStatus("");
      return;
    }
    setKpiQuick(next);
    if (next === "active") {
      setTab("active");
      setExpiringDays("");
      setStatus("");
    } else if (next === "expiring") {
      setExpiringDays(expiringDays || "30");
      setStatus("");
    } else if (next === "needsDocs") {
      setTab("active");
      setStatus("");
      setExpiringDays("");
    } else if (next === "ready") {
      setTab("done");
      setExpiringDays("");
      setStatus("");
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Пропуска</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            {admin
              ? "Заявки перевозчиков на пропуска: проверка документов, оформление и выдача готового файла."
              : "Учёт заявок и сроков пропусков с привязкой к водителю, ТС и объекту доступа"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Button variant="secondary" onClick={() => setExportOpen((v) => !v)}>
              <FileSpreadsheet size={16} /> Экспорт ▾
            </Button>
            {exportOpen && (
              <div className="absolute right-0 z-20 mt-1 w-40 overflow-hidden rounded-xl border border-border bg-surface shadow-lg">
                <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover" onClick={() => { exportList("xlsx"); setExportOpen(false); }}>
                  Excel
                </button>
                <button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover" onClick={() => { exportList("csv"); setExportOpen(false); }}>
                  CSV
                </button>
              </div>
            )}
          </div>
          {!admin && (
            <Button className="shadow-md shadow-brand/20" onClick={() => openWizard()}>
              <Plus size={16} /> Заказать пропуск
            </Button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <KpiCard
          icon={<CheckCircle2 size={22} />}
          label="Активные"
          value={kpi?.active}
          loading={loadingKpi}
          error={kpiError}
          tone="emerald"
          active={kpiQuick === "active"}
          onClick={() => applyKpi("active")}
        />
        <KpiCard
          icon={<Clock size={22} />}
          label="Заканчиваются"
          subtitle="в ближайшие 30 дней"
          value={kpi?.expiring}
          loading={loadingKpi}
          error={kpiError}
          tone="amber"
          active={kpiQuick === "expiring"}
          onClick={() => applyKpi("expiring")}
        />
        <KpiCard
          icon={<AlertTriangle size={22} />}
          label="Нужны документы"
          value={kpi?.needsDocs}
          loading={loadingKpi}
          error={kpiError}
          tone="red"
          active={kpiQuick === "needsDocs"}
          onClick={() => applyKpi("needsDocs")}
        />
        <KpiCard
          icon={<Ticket size={22} />}
          label="Готовы"
          value={kpi?.ready}
          loading={loadingKpi}
          error={kpiError}
          tone="sky"
          active={kpiQuick === "ready"}
          onClick={() => applyKpi("ready")}
        />
      </div>
      {kpiQuick === "expiring" && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">Горизонт:</span>
          {[7, 14, 30].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setExpiringDays(String(d))}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium",
                (expiringDays || "30") === String(d)
                  ? "border-brand bg-brand/10 text-brand"
                  : "border-border text-muted-foreground hover:bg-surface-hover"
              )}
            >
              {d} дней
            </button>
          ))}
          <button type="button" className="text-xs text-brand hover:underline" onClick={() => applyKpi("expiring")}>
            Сбросить
          </button>
        </div>
      )}
      {kpiQuick && kpiQuick !== "expiring" && (
        <div className="flex justify-end">
          <button type="button" className="text-xs text-brand hover:underline" onClick={() => applyKpi(kpiQuick)}>
            Сбросить фильтр KPI
          </button>
        </div>
      )}

      {items !== null && !hasAnyPasses && !filtersOn ? (
        <Card>
          <EmptyState
            title="У вас пока нет пропусков"
            description="Оформите пропуск на водителя, тягач или прицеп для работы в порту или на МКАД"
            icon={<Ticket className="h-10 w-10 text-brand/50" />}
            action={
              !admin ? (
                <Button onClick={() => openWizard()}>
                  <Plus size={16} /> Заказать пропуск
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,22rem)]">
          <Card className="min-w-0 overflow-hidden">
            <Tabs
              tabs={[
                { id: "active", label: "Активные", count: kpi?.active },
                { id: "done", label: "Готовые", count: kpi?.ready },
                { id: "history", label: "История", count: kpi?.history },
              ]}
              active={kpiQuick === "expiring" ? "" : tab || "active"}
              onChange={(id) => {
                setTab(id);
                setKpiQuick("");
                setExpiringDays("");
              }}
            />
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <div className="min-w-[200px] flex-1">
                <Input
                  icon={<Search size={14} />}
                  placeholder="Поиск по ФИО, госномеру или номеру заявки"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                />
              </div>
              <FilterSlot>
                <Select
                  options={[{ value: "", label: "Тип" }, ...PORT_PASS_TYPES]}
                  value={passType}
                  onChange={(e) => {
                    setPassType(e.target.value);
                    setPortObject("");
                  }}
                />
              </FilterSlot>
              <FilterSlot>
                <Select
                  options={[{ value: "", label: "Объект" }, ...objects.map((o) => ({ value: o.value, label: o.label }))]}
                  value={portObject}
                  onChange={(e) => setPortObject(e.target.value)}
                />
              </FilterSlot>
              <FilterSlot>
                <Select
                  options={[{ value: "", label: "Статус" }, ...PORT_PASS_STATUSES]}
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                />
              </FilterSlot>
              <FilterSlot>
                <Select
                  options={[{ value: "", label: "Оплата" }, ...PORT_PASS_PAYMENT_STATUSES]}
                  value={paymentStatus}
                  onChange={(e) => setPaymentStatus(e.target.value)}
                />
              </FilterSlot>
              <DateInput className="w-[148px] shrink-0" value={from} onChange={(e) => setFrom(e.target.value)} title="Период с" />
              <DateInput className="w-[148px] shrink-0" value={to} onChange={(e) => setTo(e.target.value)} title="Период по" />
            </div>
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <FilterSlot className="w-[168px]">
                <SearchableSelect
                  placeholder="Водитель"
                  value={filterDriverId}
                  onChange={setFilterDriverId}
                  options={(ctx?.drivers || []).map((d) => ({ value: d.id, label: d.fullName }))}
                />
              </FilterSlot>
              <FilterSlot className="w-[168px]">
                <SearchableSelect
                  placeholder="ТС"
                  value={filterVehicleId}
                  onChange={setFilterVehicleId}
                  options={(ctx?.vehicles || []).map((v) => ({
                    value: v.id,
                    label: `${maskPlateRu(v.truckNumber)} ${v.makeModel || v.displayName || ""}`.trim(),
                  }))}
                />
              </FilterSlot>
              <FilterSlot>
                <Select
                  options={[
                    { value: "", label: "Срок действия" },
                    { value: "valid", label: "Действующий" },
                    { value: "expired", label: "Истёкший" },
                  ]}
                  value={validity}
                  onChange={(e) => setValidity(e.target.value)}
                />
              </FilterSlot>
            </div>
            <div className="-mx-6 overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-y border-border text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                    <th className="px-4 py-2">№ заявки</th>
                    <th className="px-3 py-2">Создана</th>
                    <th className="px-3 py-2">Тип</th>
                    <th className="px-3 py-2">Объект</th>
                    <th className="px-3 py-2">Водитель</th>
                    <th className="px-3 py-2">ТС/прицеп</th>
                    <th className="px-3 py-2">Период действия</th>
                    <th className="px-3 py-2">Осталось</th>
                    <th className="px-3 py-2">Стоимость</th>
                    <th className="px-3 py-2">Оплата</th>
                    <th className="px-3 py-2">Статус</th>
                    <th className="px-3 py-2">Действия</th>
                  </tr>
                </thead>
                <tbody>
                  {items === null ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-sm text-muted-foreground">
                        Загрузка…
                      </td>
                    </tr>
                  ) : items.length === 0 ? (
                    <tr>
                      <td colSpan={12} className="px-4 py-8 text-sm text-muted-foreground">
                        {filtersOn
                          ? "По выбранным фильтрам ничего не найдено"
                          : tab === "done"
                            ? "Готовых пропусков пока нет"
                            : tab === "history"
                              ? "В истории пока нет заявок"
                              : "В этой вкладке пока нет заявок"}
                      </td>
                    </tr>
                  ) : (
                    items.map((p) => {
                    const active = p.id === selectedId;
                    const left = p.daysLeft ?? daysUntil(p.validTo);
                    const tone = remainingTone(left, p.expired);
                    return (
                      <tr
                        key={p.id}
                        onClick={() => {
                          setSelectedId(p.id);
                          setCardTab("overview");
                          const next = qs();
                          next.set("id", p.id);
                          if (tab) next.set("tab", tab);
                          router.replace(`${pathname}?${next.toString()}`, { scroll: false });
                        }}
                        className={cn(
                          "cursor-pointer border-b border-border/60 transition-colors",
                          active ? "bg-brand/10" : "hover:bg-surface-hover/70",
                          p.expiring && !active && "bg-amber-50/40",
                          p.status === "needs_docs" && !active && "bg-red-50/30"
                        )}
                      >
                        <td className="px-4 py-3">
                          <p className="font-semibold text-brand">{p.passNumber}</p>
                        </td>
                        <td className="whitespace-nowrap px-3 py-3 text-xs">{formatDate(p.createdAt)}</td>
                        <td className="px-3 py-3">{passTypeLabel(p.passType)}</td>
                        <td className="px-3 py-3">{displayObject(p)}</td>
                        <td className="max-w-[140px] truncate px-3 py-3">{p.objectType === "vehicle" ? "не в составе" : p.driver?.fullName || "—"}</td>
                        <td className="px-3 py-3">
                          {plate(p.vehicle?.truckNumber)}
                          {p.trailer ? <div className="text-xs text-muted-foreground">{plate(p.trailer.trailerNumber || p.trailer.truckNumber)}</div> : null}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {formatDate(p.validFrom)} — {formatDate(p.validTo)}
                        </td>
                        <td className={cn(
                          "whitespace-nowrap px-3 py-3 text-xs font-medium",
                          tone === "green" && "text-emerald-700",
                          tone === "yellow" && "text-amber-700",
                          tone === "orange" && "text-orange-700",
                          tone === "red" && "text-red-600"
                        )}>
                          {mounted ? remainingLabel(left, p.expired) : "—"}
                        </td>
                        <td className="whitespace-nowrap px-3 py-3">
                          {p.amount != null ? formatCurrency(p.amount) : "после проверки"}
                        </td>
                        <td className="px-3 py-3">
                          <Badge status={paymentBadge(p.paymentStatus)} label={passPaymentLabel(p.paymentStatus)} />
                        </td>
                        <td className="px-3 py-3">
                          <Badge status={statusBadge(p.status)} label={passStatusLabel(p.status)} />
                        </td>
                        <td className="px-3 py-3">
                          <button
                            type="button"
                            className="text-sm font-medium text-brand hover:underline"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedId(p.id);
                              setCardTab("overview");
                            }}
                          >
                            Открыть
                          </button>
                        </td>
                      </tr>
                    );
                  })
                  )}
                </tbody>
              </table>
            </div>
          </Card>

          <Card className="h-fit xl:sticky xl:top-4">
            {!selected ? (
              <p className="text-sm text-muted-foreground">Выберите заявку в таблице</p>
            ) : (
              <Detail
                pass={selected}
                admin={admin}
                isDriver={Boolean(ctx?.isDriver)}
                busy={busy}
                nominalAvailable={ctx?.nominalAvailable || 0}
                cardTab={cardTab}
                setCardTab={setCardTab}
                comment={comment}
                setComment={setComment}
                commentFile={commentFile}
                setCommentFile={setCommentFile}
                onComment={sendComment}
                onRepeat={() => repeat(selected)}
                onCancel={() => setCancelOpen(true)}
                onPay={() => patch(selected.id, { payFromAccount: true })}
                onStatus={(status, extra) => patch(selected.id, { status, ...extra })}
                onPatch={(body) => patch(selected.id, body)}
                onUpload={uploadExtra}
              />
            )}
          </Card>
        </div>
      )}

      <ResizableModal
        open={wizardOpen}
        onClose={() => setWizardOpen(false)}
        title="Заказ пропуска"
        subtitle={`Шаг ${step + 1} из 4`}
        defaultWidthRatio={0.42}
        defaultHeightRatio={0.55}
        storageKey="port-pass-wizard-v2"
        footer={
          <>
            {step > 0 && (
              <Button variant="secondary" onClick={() => setStep((s) => s - 1)}>
                Назад
              </Button>
            )}
            <Button variant="ghost" onClick={() => submitWizard(true)} disabled={saving}>
              Черновик
            </Button>
            {step < 3 ? (
              <Button
                onClick={async () => {
                  if (step === 1) await refreshWizardDocs();
                  if (step === 2) await refreshWizardDocs();
                  setStep((s) => s + 1);
                }}
              >
                Далее
              </Button>
            ) : (
              <Button onClick={() => submitWizard(false)} disabled={saving}>
                {saving ? "Отправка…" : "Отправить заявку"}
              </Button>
            )}
          </>
        }
      >
        <WizardBody
          step={step}
          form={form}
          setForm={(next) => {
            setForm(next);
            if (next.vehicleId && next.vehicleId !== form.vehicleId && ctx) {
              const v = ctx.vehicles.find((x) => x.id === next.vehicleId);
              if (v) {
                setForm({
                  ...next,
                  driverId: next.driverId || v.driver?.id || "",
                  trailerId: next.trailerId || v.assignedTrailerId || "",
                  tripId: next.tripId || ctx.trips.find((t) => t.assignedVehicleId === v.id)?.id || "",
                });
              }
            }
          }}
          ctx={ctx}
          docs={wizardDocs}
          price={wizardPrice}
          duplicate={wizardDup}
          error={formError}
          onUploadDoc={uploadWizardDoc}
        />
      </ResizableModal>

      <ResizableModal
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title="Аннулировать заявку"
        storageKey="port-pass-cancel"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelOpen(false)}>
              Закрыть
            </Button>
            <Button
              variant="danger"
              onClick={async () => {
                if (!selected || !cancelReason.trim()) return;
                const ok = await patch(selected.id, {
                  status: "cancelled",
                  cancelReason,
                  refundScenario,
                  refundAmount: refundScenario === "partial" && refundAmount ? Number(refundAmount) : undefined,
                });
                if (ok) {
                  setCancelOpen(false);
                  setCancelReason("");
                }
              }}
            >
              Аннулировать
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Причина *" value={cancelReason} onChange={(e) => setCancelReason(e.target.value)} />
          <Select
            label="Финансовый сценарий"
            options={[...PORT_PASS_REFUND_SCENARIOS]}
            value={refundScenario}
            onChange={(e) => setRefundScenario(e.target.value)}
          />
          {refundScenario === "partial" && (
            <Input
              label="Сумма частичного возврата, ₽"
              type="number"
              value={refundAmount}
              onChange={(e) => setRefundAmount(e.target.value)}
            />
          )}
          <p className="text-xs text-muted-foreground">
            Нельзя просто сменить статус: возврат учитывается в истории оплат и в экономике рейса / расходах ТС.
          </p>
        </div>
      </ResizableModal>
    </div>
  );
}

function KpiCard({
  icon,
  label,
  subtitle,
  value,
  loading,
  error,
  tone,
  active,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  subtitle?: string;
  value?: number;
  loading?: boolean;
  error?: boolean;
  tone: string;
  active?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-2xl border bg-surface px-4 py-3 text-left shadow-sm transition-all",
        active ? "border-brand bg-brand/[0.06] ring-2 ring-brand/20" : "border-border hover:border-brand/30"
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">{label}</p>
        <span className={cn("rounded-xl bg-surface-hover p-2.5", tone === "red" && "bg-red-50 text-red-600", tone === "amber" && "bg-amber-50 text-amber-700", tone === "emerald" && "bg-emerald-50 text-emerald-700", tone === "sky" && "bg-sky-50 text-sky-700")}>
          {icon}
        </span>
      </div>
      {subtitle && <p className="text-[11px] text-muted-foreground">{subtitle}</p>}
      {loading ? (
        <span className="mt-2 inline-block h-7 w-12 animate-pulse rounded bg-muted" />
      ) : error ? (
        <p className="mt-1 text-2xl font-bold text-muted-foreground" title="Не удалось получить данные">
          —
        </p>
      ) : (
        <p className="mt-1 text-2xl font-bold">{value ?? 0}</p>
      )}
    </button>
  );
}

function Detail({
  pass,
  admin,
  isDriver,
  busy,
  nominalAvailable,
  cardTab,
  setCardTab,
  comment,
  setComment,
  commentFile,
  setCommentFile,
  onComment,
  onRepeat,
  onCancel,
  onPay,
  onStatus,
  onPatch,
  onUpload,
}: {
  pass: Pass;
  admin: boolean;
  isDriver: boolean;
  busy: boolean;
  nominalAvailable: number;
  cardTab: "overview" | "docs" | "history" | "comments";
  setCardTab: (t: "overview" | "docs" | "history" | "comments") => void;
  comment: string;
  setComment: (v: string) => void;
  commentFile: File | null;
  setCommentFile: (f: File | null) => void;
  onComment: () => void;
  onRepeat: () => void;
  onCancel: () => void;
  onPay: () => void;
  onStatus: (status: string, extra?: Record<string, unknown>) => void;
  onPatch: (body: Record<string, unknown>) => void;
  onUpload: (id: string, file: File, kind: string) => void;
}) {
  const left = pass.daysLeft ?? daysUntil(pass.validTo);
  const tone = remainingTone(left, pass.expired);
  const next = nextPassAction(pass);
  const canPay = !isDriver && !admin && pass.amount != null && pass.paymentStatus !== "paid" && (pass.remaining || 0) > 0;
  const payDisabledReason = isDriver
    ? "Оплата со счёта доступна владельцу компании"
    : admin
      ? "Менеджер фиксирует оплату в обработке заявки"
      : pass.amount == null
        ? "Стоимость ещё не рассчитана"
        : pass.paymentStatus === "paid"
          ? "Уже оплачено"
          : (pass.remaining || 0) > nominalAvailable
            ? "Недостаточно средств на счёте РУСИНВЕСТ"
            : null;
  const remaining = pass.remaining ?? (pass.amount != null ? pass.amount - (pass.amountPaid || 0) : 0);
  const repeatPrimary = ["done", "rejected", "cancelled"].includes(pass.status) || pass.expired;
  const hideRepeat = pass.status === "draft";
  const downloadDisabled = !pass.passFileJson;
  const docStateLabel: Record<string, string> = {
    ready: "Актуален",
    expiring: "Истекает",
    expired: "Просрочен",
    missing: "Отсутствует",
  };
  const [amountDraft, setAmountDraft] = useState(pass.amount != null ? String(pass.amount) : "");
  const [extPay, setExtPay] = useState("");
  useEffect(() => {
    setAmountDraft(pass.amount != null ? String(pass.amount) : "");
  }, [pass.id, pass.amount]);
  const passport = pass.driver?.identityDocuments?.find((d) => d.documentType === "passport_rf");
  const vehicleSts = pass.vehicle?.stsSeries || pass.vehicle?.stsNumber
    ? [pass.vehicle.stsSeries, pass.vehicle.stsNumber].filter(Boolean).join(" ")
    : null;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold">{pass.passNumber}</h2>
            <Badge status={statusBadge(pass.status)} label={passStatusLabel(pass.status)} />
          </div>
          {pass.tripId && pass.tripNumber && (
            <a href={`/carrier/trips/${pass.tripId}`} className="mt-1 inline-block text-xs text-brand hover:underline">
              Рейс {pass.tripNumber}
            </a>
          )}
          {admin && pass.company?.companyName && <p className="text-xs text-muted-foreground">{pass.company.companyName}</p>}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2 rounded-xl bg-muted/30 px-3 py-2 text-[11px]">
        <div>
          <p className="text-muted-foreground">Статус</p>
          <p className="font-semibold">{passStatusLabel(pass.status)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Оплата</p>
          <p className="font-semibold">{passPaymentLabel(pass.paymentStatus)}</p>
        </div>
        <div>
          <p className="text-muted-foreground">Следующее действие</p>
          <p className="font-semibold">{next.action}</p>
        </div>
      </div>

      <div className="flex gap-1 border-b border-border">
        {(
          [
            ["overview", "Обзор"],
            ["docs", "Документы"],
            ["history", "История"],
            ["comments", "Комментарии"],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setCardTab(id)}
            className={cn("relative px-2.5 py-2 text-xs font-medium", cardTab === id ? "text-brand" : "text-muted-foreground")}
          >
            {label}
            {cardTab === id && <span className="absolute bottom-0 left-1 right-1 h-0.5 rounded-full bg-brand" />}
          </button>
        ))}
      </div>

      {cardTab === "overview" && (
      <div className="space-y-4">
      {(pass.expiring || pass.expired) && pass.status === "done" && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {pass.expired ? "Срок пропуска истёк." : `Срок истекает через ${left} дн.`}{" "}
          <button type="button" className="font-semibold underline" onClick={onRepeat}>
            Продлить / Повторить заказ
          </button>
        </div>
      )}

      <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
        <Field icon={<Ticket size={14} />} label="Тип" value={`${passTypeLabel(pass.passType)} · ${objectTypeLabel(pass.objectType)}`} />
        <Field label="Объект" value={displayObject(pass)} />
        <div>
          <p className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground"><User size={12} /> Водитель</p>
          <p className="font-medium">{pass.objectType === "vehicle" ? "не входит в состав заявки" : pass.driver?.fullName || "—"}</p>
          {(passport || pass.driver?.licenseNumber) && pass.objectType !== "vehicle" && (
            <p className="text-[11px] text-muted-foreground">
              {[passport ? `паспорт ${[passport.series, passport.number].filter(Boolean).join(" ")}` : null, pass.driver?.licenseNumber ? `ВУ ${pass.driver.licenseNumber}` : null]
                .filter(Boolean)
                .join(" · ")}
            </p>
          )}
        </div>
        <div>
          <p className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground"><Truck size={12} /> ТС</p>
          <p className="font-medium">
            {pass.vehicle ? `${pass.vehicle.makeModel || pass.vehicle.displayName || ""} ${plate(pass.vehicle.truckNumber)}`.trim() : "—"}
          </p>
          {(pass.vehicle?.vin || vehicleSts) && (
            <p className="text-[11px] text-muted-foreground">
              {[pass.vehicle?.vin ? `VIN ${pass.vehicle.vin}` : null, vehicleSts ? `СТС ${vehicleSts}` : null].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        <Field label="Прицеп" value={pass.trailer ? plate(pass.trailer.trailerNumber || pass.trailer.truckNumber) : "—"} />
        <div>
          <p className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground"><Calendar size={12} /> Период</p>
          <p className="font-medium">{formatDate(pass.validFrom)} — {formatDate(pass.validTo)}</p>
          <p className={cn(
            "text-xs font-medium",
            tone === "green" && "text-emerald-700",
            tone === "yellow" && "text-amber-700",
            tone === "orange" && "text-orange-700",
            tone === "red" && "text-red-600"
          )}>
            Осталось: {remainingLabel(left, pass.expired)}
          </p>
        </div>
        <Field icon={<Wallet size={14} />} label="Стоимость" value={pass.amount != null ? formatCurrency(pass.amount) : "Стоимость будет рассчитана после проверки"} />
        <Field icon={<Wallet size={14} />} label="Оплата" value={passPaymentLabel(pass.paymentStatus)} />
        <Field
          label="Документы"
          value={pass.docsTotal != null ? `${pass.docsReady}/${pass.docsTotal} готовы` : "—"}
          warn={pass.docsReady != null && pass.docsTotal != null && pass.docsReady < pass.docsTotal}
        />
        {pass.issuedAt && <Field label="Оформлен" value={formatDate(pass.issuedAt)} />}
      </div>
      {pass.rejectReason && <p className="text-sm text-red-600">Причина отклонения: {pass.rejectReason}</p>}
      {pass.cancelReason && <p className="text-sm text-red-600">Причина аннулирования: {pass.cancelReason}</p>}

      <Section title="Оплаты">
        {pass.payments.length === 0 ? (
          <p className="text-xs text-muted-foreground">Платежей пока нет</p>
        ) : (
          <ul className="space-y-1.5 text-sm">
            {pass.payments.map((p) => (
              <li key={p.id} className="flex justify-between gap-2">
                <span>
                  {p.refundAmount ? `Возврат ${formatCurrency(p.refundAmount)}` : formatCurrency(p.amount)}
                  <span className="text-xs text-muted-foreground">
                    {" "}
                    · {p.method === "rusinvest_account" ? "счёт РУСИНВЕСТ" : p.method || "внешний"}
                    {p.operationRef ? ` · ${p.operationRef}` : ""}
                  </span>
                </span>
                <span className="text-xs text-muted-foreground">{formatDate(p.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Стоимость {pass.amount != null ? formatCurrency(pass.amount) : "—"} · оплачено {formatCurrency(pass.amountPaid || 0)}
          {pass.amount != null ? ` · остаток ${formatCurrency(remaining)}` : ""}
        </p>
      </Section>

      <Section title="Действия">
        <div className="flex flex-col gap-2">
          {pass.passFileJson ? (
            <a href={`/api/port-passes/${pass.id}/files?kind=pass`} className="inline-flex">
              <Button className="w-full">
                <Download size={16} /> Скачать пропуск
              </Button>
            </a>
          ) : (
            <div>
              <Button className="w-full" variant="secondary" disabled title="Готовый файл ещё не загружен">
                <Download size={16} /> Скачать пропуск
              </Button>
              {downloadDisabled && <p className="mt-1 text-[11px] text-muted-foreground">Недоступно: готовый файл пропуска ещё не загружен</p>}
            </div>
          )}
          {!hideRepeat && (
            <Button variant={repeatPrimary ? "primary" : "outline"} onClick={onRepeat}>
              <RefreshCw size={16} /> Повторить заказ
            </Button>
          )}
          {canPay ? (
            <Button variant="outline" onClick={onPay} disabled={busy || remaining > nominalAvailable}>
              <Wallet size={16} /> Оплатить со счёта РУСИНВЕСТ
              {nominalAvailable > 0 ? ` · доступно ${formatCurrency(nominalAvailable)}` : ""}
            </Button>
          ) : (
            payDisabledReason && (
              <div>
                <Button variant="outline" className="w-full" disabled>
                  <Wallet size={16} /> Оплатить со счёта РУСИНВЕСТ
                </Button>
                <p className="mt-1 text-[11px] text-muted-foreground">{payDisabledReason}</p>
              </div>
            )
          )}
          {admin && (
            <details className="rounded-xl border border-border px-3 py-2">
              <summary className="cursor-pointer text-sm font-medium">Обработка заявки</summary>
              <div className="mt-3 space-y-2">
                <Input label="Стоимость, ₽" type="number" value={amountDraft} onChange={(e) => setAmountDraft(e.target.value)} />
                <Button variant="secondary" className="w-full" disabled={busy || !amountDraft} onClick={() => onPatch({ amount: Number(amountDraft) })}>
                  Сохранить стоимость
                </Button>
                {pass.amount != null && pass.paymentStatus !== "paid" && (
                  <>
                    <Input label="Внешний платёж, ₽" type="number" value={extPay} onChange={(e) => setExtPay(e.target.value)} />
                    <Button
                      variant="secondary"
                      className="w-full"
                      disabled={busy || !extPay}
                      onClick={() => {
                        onPatch({ payment: { amount: Number(extPay), method: "external", note: "Внешняя оплата" } });
                        setExtPay("");
                      }}
                    >
                      Зафиксировать внешнюю оплату
                    </Button>
                  </>
                )}
                {pass.status !== "done" && (
                  <>
                    <Button variant="secondary" className="w-full" onClick={() => onStatus("in_progress")} disabled={busy}>
                      В работу
                    </Button>
                    <Button variant="secondary" className="w-full" onClick={() => onStatus("needs_docs")} disabled={busy}>
                      Запросить документы
                    </Button>
                    <label className="inline-flex w-full cursor-pointer">
                      <span className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand px-4 py-2.5 text-sm font-medium text-white">
                        <Paperclip size={16} /> Загрузить готовый пропуск
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) onUpload(pass.id, f, "pass");
                          e.target.value = "";
                        }}
                      />
                    </label>
                    <Button
                      variant="danger"
                      className="w-full"
                      onClick={() => {
                        const reason = prompt("Причина отклонения");
                        if (reason) onStatus("rejected", { rejectReason: reason });
                      }}
                    >
                      Отклонить
                    </Button>
                  </>
                )}
              </div>
            </details>
          )}
          {pass.status !== "cancelled" && pass.status !== "rejected" && (
            <Button variant="ghost" onClick={onCancel}>
              <Ban size={16} /> Аннулировать
            </Button>
          )}
          <details className="text-sm">
            <summary className="flex cursor-pointer items-center gap-2 text-muted-foreground">
              <Flag size={14} /> Сообщить о проблеме
            </summary>
            <p className="mt-2 text-xs text-muted-foreground">Опишите проблему в комментарии — менеджер РУСИНВЕСТ увидит сообщение в ленте заявки.</p>
          </details>
        </div>
      </Section>
      </div>
      )}

      {cardTab === "docs" && (
        <ul className="space-y-2">
          {(pass.docs || []).map((d) => (
            <DocDropRow
              key={d.key}
              label={d.label}
              state={d.state}
              detail={d.detail}
              ready={d.ready}
              stateLabel={docStateLabel[d.state] || d.detail}
              onFile={(file) => onUpload(pass.id, file, d.key)}
            />
          ))}
        </ul>
      )}

      {cardTab === "history" && (
        <ol className="space-y-3 border-l border-border pl-4">
          {pass.statusLog.map((e) => (
            <li key={e.id} className="relative text-sm">
              <span className="absolute -left-[21px] top-1.5 h-2.5 w-2.5 rounded-full bg-brand" />
              <p className="font-medium">{e.event}</p>
              <p className="text-xs text-muted-foreground">
                {formatDateTime(e.createdAt)}
                {e.createdBy ? ` · ${e.createdBy}` : " · система"}
              </p>
            </li>
          ))}
        </ol>
      )}

      {cardTab === "comments" && (
        <div>
          <div className="max-h-48 space-y-2 overflow-y-auto">
            {pass.comments.map((c) => (
              <div key={c.id} className="rounded-xl bg-surface-hover/70 px-3 py-2 text-sm">
                <p className="text-xs text-muted-foreground">
                  {c.authorRole} · {c.authorName} · {formatDateTime(c.createdAt)}
                </p>
                <p>{c.text}</p>
                {c.fileJson && (
                  <a href={`/api/port-passes/${pass.id}/files?kind=comment&file=${c.id}`} className="mt-1 inline-flex items-center gap-1 text-xs text-brand hover:underline">
                    <Paperclip size={12} /> {c.fileJson.fileName}
                  </a>
                )}
              </div>
            ))}
          </div>
          <div className="mt-2 flex gap-2">
            <Textarea value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Сообщение менеджеру…" className="min-h-[64px]" />
          </div>
          <div className="mt-2 flex items-center justify-between gap-2">
            <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-brand">
              <Paperclip size={14} />
              {commentFile ? commentFile.name : "Прикрепить файл"}
              <input
                type="file"
                className="hidden"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                onChange={(e) => {
                  setCommentFile(e.target.files?.[0] || null);
                  e.target.value = "";
                }}
              />
            </label>
            <Button size="sm" onClick={onComment} disabled={busy || (!comment.trim() && !commentFile)}>
              <Send size={14} /> Отправить
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function DocDropRow({
  label,
  state,
  detail,
  ready,
  stateLabel,
  onFile,
}: {
  label: string;
  state: string;
  detail: string;
  ready: boolean;
  stateLabel: string;
  onFile: (file: File) => void;
}) {
  const [drag, setDrag] = useState(false);
  return (
    <li
      className={cn(
        "flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm",
        drag ? "border-brand bg-brand/5" : "border-border"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDrag(true);
      }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = e.dataTransfer.files?.[0];
        if (f) onFile(f);
      }}
    >
      <div>
        <p className="font-medium">{label}</p>
        <p
          className={cn(
            "text-xs",
            state === "ready" && "text-emerald-700",
            state === "expiring" && "text-amber-700",
            (state === "expired" || state === "missing") && "text-red-600"
          )}
        >
          {stateLabel} · {detail}
        </p>
        <p className="text-[11px] text-muted-foreground">Перетащите файл сюда, загрузите или снимите фото</p>
      </div>
      {ready && state !== "expired" ? (
        <CheckCircle2 size={16} className="text-emerald-600" />
      ) : (
        <div className="flex shrink-0 flex-col items-end gap-1">
          <label className="cursor-pointer text-xs font-medium text-brand">
            Загрузить
            <input
              type="file"
              className="hidden"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.target.value = "";
              }}
            />
          </label>
          <label className="cursor-pointer text-xs font-medium text-brand">
            Камера
            <input
              type="file"
              className="hidden"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onFile(f);
                e.target.value = "";
              }}
            />
          </label>
        </div>
      )}
    </li>
  );
}

function WizardBody({
  step,
  form,
  setForm,
  ctx,
  docs,
  price,
  duplicate,
  error,
  onUploadDoc,
}: {
  step: number;
  form: typeof emptyForm;
  setForm: (f: typeof emptyForm) => void;
  ctx: Ctx | null;
  docs: DocCheck[];
  price: number | null;
  duplicate: { id: string; passNumber: string } | null;
  error: string | null;
  onUploadDoc: (docKey: string, file: File) => void;
}) {
  const objects = form.passType === "mkad" ? MKAD_OBJECTS : PORT_OBJECTS;
  const presets = PORT_PASS_PERIOD_PRESETS[form.passType] || PORT_PASS_PERIOD_PRESETS.port;
  const vehicle = ctx?.vehicles.find((v) => v.id === form.vehicleId);
  const driver = ctx?.drivers.find((d) => d.id === form.driverId);
  const trailer = ctx?.trailers.find((t) => t.id === form.trailerId);

  return (
    <div className="space-y-4">
      {error && <p className="rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {duplicate && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          Уже есть действующий пропуск {duplicate.passNumber}. Если это не дубль — подтвердите отправку.
        </p>
      )}

      {step === 0 && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">Выберите тип пропуска. Справочник расширяется — сейчас Порт и МКАД.</p>
          <div className="grid grid-cols-2 gap-3">
            {PORT_PASS_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() =>
                  setForm({
                    ...form,
                    passType: t.value,
                    portObject: t.value === "mkad" ? "mkad" : "nutep",
                    validTo: addDaysIso(form.validFrom, t.value === "mkad" ? 365 : 30),
                  })
                }
                className={cn(
                  "rounded-2xl border px-4 py-5 text-left",
                  form.passType === t.value ? "border-brand bg-brand/5 ring-2 ring-brand/20" : "border-border hover:border-brand/30"
                )}
              >
                <p className="font-semibold">{t.label}</p>
                <p className="mt-1 text-xs text-muted-foreground">{t.value === "port" ? "Терминал, порт, территория" : "МКАД / ТТК / СК"}</p>
              </button>
            ))}
          </div>
          <Select
            label="Объект доступа"
            options={objects.map((o) => ({ value: o.value, label: o.label }))}
            value={form.portObject}
            onChange={(e) => setForm({ ...form, portObject: e.target.value })}
          />
          {form.portObject === "other" && (
            <Input
              label="Название объекта"
              value={form.objectLabel}
              onChange={(e) => setForm({ ...form, objectLabel: e.target.value })}
              placeholder="Порт, терминал или территория"
            />
          )}
        </div>
      )}

      {step === 1 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Select
            label="Состав заявки"
            options={[...PORT_PASS_OBJECT_TYPES]}
            value={form.objectType}
            onChange={(e) => setForm({ ...form, objectType: e.target.value })}
          />
          {(form.objectType === "driver" || form.objectType === "driver_vehicle" || form.objectType === "truck_trailer") && (
            <SearchableSelect
              label="Водитель"
              value={form.driverId}
              onChange={(v) => setForm({ ...form, driverId: v })}
              options={(ctx?.drivers || []).map((d) => ({ value: d.id, label: d.fullName }))}
              placeholder="Выберите из справочника"
            />
          )}
          {(form.objectType === "vehicle" || form.objectType === "driver_vehicle" || form.objectType === "truck_trailer") && (
            <SearchableSelect
              label="Тягач"
              value={form.vehicleId}
              onChange={(v) => setForm({ ...form, vehicleId: v })}
              options={(ctx?.vehicles || []).map((v) => ({ value: v.id, label: `${maskPlateRu(v.truckNumber)} ${v.makeModel || v.displayName || ""}`.trim() }))}
              placeholder="Из автопарка"
            />
          )}
          {form.objectType === "truck_trailer" && (
            <SearchableSelect
              label="Прицеп"
              value={form.trailerId}
              onChange={(v) => setForm({ ...form, trailerId: v })}
              options={(ctx?.trailers || []).map((t) => ({ value: t.id, label: maskPlateRu(t.trailerNumber || t.truckNumber) }))}
              placeholder="Из автопарка"
            />
          )}
          <SearchableSelect
            label="Рейс (необязательно)"
            value={form.tripId}
            onChange={(v) => setForm({ ...form, tripId: v })}
            options={(ctx?.trips || []).map((t) => ({ value: t.id, label: t.label }))}
            placeholder="Не привязывать"
          />
          {driver && (
            <div className="sm:col-span-2 rounded-xl bg-surface-hover/60 px-3 py-2 text-xs text-muted-foreground">
              {driver.fullName} · {driver.phone}
              {driver.passport ? ` · паспорт ${driver.passport}` : ""}
              {driver.licenseNumber ? ` · ВУ ${driver.licenseNumber}` : ""}
            </div>
          )}
          {vehicle && (
            <div className="sm:col-span-2 rounded-xl bg-surface-hover/60 px-3 py-2 text-xs text-muted-foreground">
              {vehicle.makeModel || vehicle.displayName} · {maskPlateRu(vehicle.truckNumber)}
              {vehicle.vin ? ` · VIN ${vehicle.vin}` : ""}
              {vehicle.stsSeries || vehicle.stsNumber ? ` · СТС ${[vehicle.stsSeries, vehicle.stsNumber].filter(Boolean).join(" ")}` : ""}
            </div>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {presets.map((p) => (
              <button
                key={p.days}
                type="button"
                className="rounded-full border border-border px-3 py-1 text-xs hover:border-brand"
                onClick={() => setForm({ ...form, validTo: addDaysIso(form.validFrom || todayIso(), p.days) })}
              >
                {p.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3">
            <DateInput label="Действует с" value={form.validFrom} onChange={(e) => setForm({ ...form, validFrom: e.target.value })} />
            <DateInput label="Действует по" value={form.validTo} onChange={(e) => setForm({ ...form, validTo: e.target.value })} />
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-4">
          <p className="text-sm">
            Документы готовы: <b>{docs.filter((d) => d.ready).length}/{docs.length || 0}</b>
          </p>
          <ul className="space-y-2">
            {docs.map((d) => (
              <li key={d.key} className="flex items-center justify-between rounded-xl border border-border px-3 py-2 text-sm">
                <div>
                  <p className="font-medium">{d.label}</p>
                  <p className={cn("text-xs", d.ready ? "text-emerald-700" : "text-red-600")}>{d.detail}</p>
                </div>
                {d.ready ? (
                  <CheckCircle2 size={16} className="text-emerald-600" />
                ) : (
                  <label className="cursor-pointer text-xs font-medium text-brand">
                    Загрузить
                    <input
                      type="file"
                      className="hidden"
                      accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadDoc(d.key, f);
                        e.target.value = "";
                      }}
                    />
                  </label>
                )}
              </li>
            ))}
          </ul>
          <div className="rounded-2xl border border-border bg-surface-hover/40 p-4">
            <p className="text-sm font-semibold">Итог заказа</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <Field label="Тип" value={passTypeLabel(form.passType)} />
              <Field label="Объект" value={form.objectLabel || passObjectLabel(form.passType, form.portObject)} />
              <Field label="Водитель" value={driver?.fullName || "—"} />
              <Field label="ТС" value={vehicle ? plate(vehicle.truckNumber) : "—"} />
              <Field label="Прицеп" value={trailer ? plate(trailer.trailerNumber || trailer.truckNumber) : "—"} />
              <Field label="Период" value={`${formatDate(form.validFrom)} — ${formatDate(form.validTo)}`} />
            </div>
            <p className="mt-3 text-base font-bold">
              {price != null ? formatCurrency(price) : "Стоимость будет рассчитана после проверки"}
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, warn, icon }: { label: string; value: string; warn?: boolean; icon?: ReactNode }) {
  return (
    <div>
      <p className="inline-flex items-center gap-1 text-[11px] uppercase tracking-wide text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className={cn("font-medium", warn && "text-red-600")}>{value}</p>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </div>
  );
}
