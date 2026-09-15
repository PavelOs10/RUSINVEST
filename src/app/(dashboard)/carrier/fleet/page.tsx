"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Users } from "lucide-react";
import { Button, Input, Select, Badge, Tabs, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { ResizableModal } from "@/components/ui/resizable-modal";
import { TableCard } from "@/components/ui/table-card";
import { ResizableTh } from "@/components/ui/resizable-th";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { DriverForm, type DriverDetail } from "@/components/features/driver-form";
import {
  getIdentityDocumentLabel,
  getDriverStatusLabel,
  maskDocumentNumber,
  maskPhone,
  getLicenseExpiryStatus,
  formatLicenseExpiry,
  formatDriverRating,
  getDriverLicense,
} from "@/lib/driver-options";
import { Pencil, Trash2 } from "lucide-react";
import { VehicleCard } from "@/components/features/vehicle-card";
import {
  getFleetStatusLabel,
  getOwnershipLabel,
  getBodyTypeLabel,
  FLEET_STATUS_OPTIONS,
  FLEET_TYPE_FILTER_OPTIONS,
  type FleetVehicle,
} from "@/lib/fleet-options";

type TabId = "drivers" | "fleet";
type FleetSubTab = "trucks" | "trailers";

type DriverRow = DriverDetail & { status: string };

type VehicleModal =
  | { kind: "truck" | "trailer"; mode: "create" }
  | { kind: "truck" | "trailer"; mode: "view" | "edit"; vehicle: FleetVehicle };

export default function CarrierFleetPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const initialTab: TabId = tabParam === "drivers" ? "drivers" : "fleet";
  const [tab, setTabState] = useState<TabId>(initialTab);

  useEffect(() => {
    setTabState(tabParam === "drivers" ? "drivers" : tabParam === "fleet" ? "fleet" : "fleet");
  }, [tabParam]);

  function setTab(next: TabId) {
    setTabState(next);
    const params = new URLSearchParams(searchParams.toString());
    params.set("tab", next);
    router.replace(`/carrier/fleet?${params.toString()}`, { scroll: false });
  }
  const [fleetSubTab, setFleetSubTab] = useState<FleetSubTab>("trucks");
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterGroup, setFilterGroup] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [data, setData] = useState<{ vehicles: FleetVehicle[]; drivers: DriverRow[] } | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editingDriver, setEditingDriver] = useState<DriverRow | null>(null);
  const [creatingDriver, setCreatingDriver] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [vehicleModal, setVehicleModal] = useState<VehicleModal | null>(null);
  const [fleetArchive, setFleetArchive] = useState(false);

  const driverCols = useResizableColumns("fleet-drivers", {
    fio: 14, vehicle: 10, trailer: 10, passport: 14, phone: 10, license: 12, status: 10, actions: 8,
  });
  const truckCols = useResizableColumns("fleet-trucks", {
    name: 14, trailer: 12, status: 10, ownership: 12, type: 10, group: 10, driver: 12, actions: 8,
  });
  const trailerCols = useResizableColumns("fleet-trailers", {
    name: 16, coupled: 14, status: 12, ownership: 14, type: 12, group: 12, actions: 8,
  });
  const driverFont = useTableFontSize("fleet-drivers", 12);
  const truckFont = useTableFontSize("fleet-trucks", 12);
  const trailerFont = useTableFontSize("fleet-trailers", 12);

  async function loadFleet() {
    try {
      const res = await fetch("/api/fleet");
      const json = await res.json();
      if (!res.ok) {
        setLoadError(json.error || "Не удалось загрузить автопарк");
        setData({ vehicles: [], drivers: [] });
        return;
      }
      if (!Array.isArray(json.vehicles) || !Array.isArray(json.drivers)) {
        setLoadError("Некорректный ответ сервера");
        setData({ vehicles: [], drivers: [] });
        return;
      }
      setLoadError(null);
      setData({ vehicles: json.vehicles, drivers: json.drivers });
    } catch {
      setLoadError("Ошибка сети при загрузке автопарка");
      setData({ vehicles: [], drivers: [] });
    }
  }

  useEffect(() => {
    loadFleet();
  }, []);

  const openedVehicleFromQuery = useRef(false);
  useEffect(() => {
    const id = searchParams.get("vehicleId");
    if (!id || !data?.vehicles.length || openedVehicleFromQuery.current) return;
    const v = data.vehicles.find((x) => x.id === id);
    if (!v) return;
    openedVehicleFromQuery.current = true;
    setVehicleModal({
      kind: v.vehicleKind === "trailer" ? "trailer" : "truck",
      mode: "view",
      vehicle: v,
    });
  }, [data, searchParams]);

  async function refresh() {
    await loadFleet();
    router.refresh();
  }

  async function deleteDriver(id: string) {
    if (!confirm("Удалить водителя?")) return;
    setDeletingId(id);
    const res = await fetch(`/api/fleet/${id}?entityType=driver`, { method: "DELETE" });
    setDeletingId(null);
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Не удалось удалить");
      return;
    }
    refresh();
  }

  async function deleteVehicle(id: string, kind: "truck" | "trailer") {
    if (!confirm(`Удалить ${kind === "trailer" ? "прицеп" : "автомобиль"}?`)) return;
    setDeletingId(id);
    const res = await fetch(`/api/fleet/${id}?entityType=vehicle`, { method: "DELETE" });
    setDeletingId(null);
    if (!res.ok) {
      const data = await res.json();
      alert(data.error || "Не удалось удалить");
      return;
    }
    refresh();
  }

  function driverPhones(d: DriverRow) {
    if (d.phones?.length) return d.phones.map((p) => p.phone).join(", ");
    return d.phone;
  }

  function driverPassportData(d: DriverRow) {
    const doc = d.identityDocuments?.find((x) => x.isPrimary && x.documentType !== "driver_license")
      || d.identityDocuments?.find((x) => x.documentType !== "driver_license");
    if (!doc) return "—";
    return `${getIdentityDocumentLabel(doc.documentType)} ${maskDocumentNumber(doc.series, doc.number)}`;
  }

  function driverTrailerLabel(d: DriverRow) {
    const trailer = d.assignedVehicle?.assignedTrailer;
    if (!trailer) return "—";
    return trailer.displayName || trailer.trailerNumber || trailer.truckNumber || "—";
  }

  function licenseCellClass(status: ReturnType<typeof getLicenseExpiryStatus>) {
    if (status === "expired") return "bg-red-500/15 text-red-700 dark:text-red-300";
    if (status === "soon") return "bg-amber-500/15 text-amber-800 dark:text-amber-300";
    return "";
  }

  if (!data) return <LoadingSpinner />;

  const vehicles = data.vehicles ?? [];
  const drivers = data.drivers ?? [];
  const trucks = vehicles.filter((v) => v.vehicleKind !== "trailer");
  const trailers = vehicles.filter((v) => v.vehicleKind === "trailer");
  const groups = [...new Set(vehicles.map((v) => v.vehicleGroup).filter(Boolean))] as string[];
  const typeFilterOptions = FLEET_TYPE_FILTER_OPTIONS.map((o) => ({ value: o.value, label: o.label }));

  function openAdd() {
    if (tab === "drivers") return;
    setVehicleModal({ kind: fleetSubTab === "trailers" ? "trailer" : "truck", mode: "create" });
  }

  function vehicleName(v: FleetVehicle) {
    const model = v.makeModel || v.displayName;
    return model ? `${model} (${v.truckNumber})` : v.truckNumber;
  }

  function driverVehicleLabel(d: DriverRow) {
    const v = d.assignedVehicle || d.vehicle;
    if (!v) return "—";
    return vehicleName(v as FleetVehicle);
  }

  const q = search.toLowerCase();
  const matchVehicle = (v: FleetVehicle) => {
    const name = String(v.displayName || v.truckNumber || "").toLowerCase();
    if (q && !name.includes(q) && !v.truckNumber.toLowerCase().includes(q)) return false;
    if (filterGroup && v.vehicleGroup !== filterGroup) return false;
    if (filterStatus && v.fleetStatus !== filterStatus) return false;
    if (filterType) {
      if (filterType === "trailer" || filterType === "semi_trailer") {
        if (v.vehicleKind !== "trailer" || v.bodyType !== filterType) return false;
      } else if (v.vehicleKind === "trailer" || v.bodyType !== filterType) {
        return false;
      }
    }
    if (tab === "fleet" && fleetSubTab === "trucks" && v.vehicleKind === "trailer") return false;
    if (tab === "fleet" && fleetSubTab === "trailers" && v.vehicleKind !== "trailer") return false;
    // 4.11 Активные / Архив
    const isArchived = (v.fleetStatus || "active") !== "active";
    if (fleetArchive !== isArchived) return false;
    return true;
  };
  const activeCount = vehicles.filter((v) => (v.fleetStatus || "active") === "active").length;
  const archivedCount = vehicles.length - activeCount;

  const filterDriver = (d: DriverRow) =>
    !q || d.fullName.toLowerCase().includes(q) || d.phone.includes(q);

  return (
    <div className="space-y-6">
      {loadError && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
          {loadError}
          <button type="button" className="ml-3 underline" onClick={() => loadFleet()}>
            Повторить
          </button>
        </div>
      )}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-2xl font-bold">Автопарк</h1>
        <div className="flex gap-2">
          {tab === "drivers" && (
            <Button onClick={() => setCreatingDriver(true)}>+ Добавить водителя</Button>
          )}
          {tab === "fleet" && (
            <Button variant="accent" onClick={openAdd}>+ Добавить {fleetSubTab === "trailers" ? "прицеп" : "ТС"}</Button>
          )}
        </div>
      </div>

      <Tabs
        tabs={[
          { id: "drivers", label: "Водители" },
          { id: "fleet", label: "Список ТС" },
        ]}
        active={tab}
        onChange={(id) => { setTab(id as TabId); setFilterType(""); setFilterGroup(""); setFilterStatus(""); setSearch(""); }}
      />

      {tab === "fleet" && (
        <Tabs
          tabs={[
            { id: "trucks", label: "Автомобили" },
            { id: "trailers", label: "Прицепы" },
          ]}
          active={fleetSubTab}
          onChange={(id) => { setFleetSubTab(id as FleetSubTab); setFilterType(""); setFilterGroup(""); setFilterStatus(""); }}
        />
      )}

      {tab === "fleet" && (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setFleetArchive(false)}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${!fleetArchive ? "bg-brand text-white" : "bg-surface border border-border text-muted-foreground hover:text-foreground"}`}
          >
            Активные ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFleetArchive(true)}
            className={`rounded-xl px-4 py-1.5 text-sm font-medium transition ${fleetArchive ? "bg-brand text-white" : "bg-surface border border-border text-muted-foreground hover:text-foreground"}`}
          >
            Архив ({archivedCount})
          </button>
        </div>
      )}

      {tab === "fleet" && (
        <Card>
          <div className="flex flex-wrap items-end gap-2">
            <Input placeholder="Название" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-[140px]" />
            <Select
              label="Тип"
              options={[{ value: "", label: "Все" }, ...typeFilterOptions]}
              value={filterType}
              onChange={(e) => setFilterType(e.target.value)}
              className="min-w-[140px]"
            />
            <Select
              label="Группа"
              options={[{ value: "", label: "Все" }, ...groups.map((g) => ({ value: g, label: g }))]}
              value={filterGroup}
              onChange={(e) => setFilterGroup(e.target.value)}
              className="min-w-[120px]"
            />
            <Select
              label="Статус"
              options={[{ value: "", label: "Все" }, ...FLEET_STATUS_OPTIONS.map((o) => ({ value: o.value, label: o.label }))]}
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              className="min-w-[130px]"
            />
            <Button type="button" variant="secondary" size="sm" onClick={() => { setSearch(""); setFilterType(""); setFilterGroup(""); setFilterStatus(""); }}>
              Сброс
            </Button>
          </div>
        </Card>
      )}

      {tab === "drivers" ? (
        <>
          <div className="flex gap-2 flex-wrap">
            <Input placeholder="Поиск водителя..." value={search} onChange={(e) => setSearch(e.target.value)} className="max-w-xs" />
          </div>
          <TableCard tableId="fleet-drivers" title="Список водителей" defaultFontSize={12}>
            <div className="overflow-x-auto">
              <table
                data-table-id="fleet-drivers"
                className="w-full table-fixed min-w-[1100px]"
                style={{ fontSize: `${driverFont.fontSizePx}px` }}
              >
                <colgroup>
                  {Object.entries(driverCols.widths).map(([k, pct]) => (
                    <col key={k} style={{ width: `${pct}%` }} />
                  ))}
                </colgroup>
                <thead>
                  <tr className="border-b border-border text-muted-foreground text-left">
                    <ResizableTh colKey="fio" width={driverCols.widths.fio} onResizeStart={driverCols.startResize} className="pb-3 pr-3">ФИО</ResizableTh>
                    <ResizableTh colKey="vehicle" width={driverCols.widths.vehicle} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Машина</ResizableTh>
                    <ResizableTh colKey="trailer" width={driverCols.widths.trailer} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Прицеп</ResizableTh>
                    <ResizableTh colKey="passport" width={driverCols.widths.passport} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Паспортные данные</ResizableTh>
                    <ResizableTh colKey="phone" width={driverCols.widths.phone} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Тел.</ResizableTh>
                    <ResizableTh colKey="license" width={driverCols.widths.license} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Срок действия прав</ResizableTh>
                    <ResizableTh colKey="status" width={driverCols.widths.status} onResizeStart={driverCols.startResize} className="pb-3 pr-3">Статус</ResizableTh>
                    <ResizableTh colKey="actions" width={driverCols.widths.actions} onResizeStart={driverCols.startResize} className="pb-3">···</ResizableTh>
                  </tr>
                </thead>
                <tbody>
                  {drivers.filter(filterDriver).map((d) => {
                    const licenseStatus = getLicenseExpiryStatus(d.identityDocuments);
                    const license = getDriverLicense(d.identityDocuments);
                    return (
                    <tr
                      key={d.id}
                      className="border-b border-border/50 hover:bg-surface-hover/70 align-middle cursor-pointer"
                      onClick={() => setEditingDriver(d)}
                    >
                      <td className="py-2 pr-3 font-medium max-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <div className="h-8 w-8 rounded-full bg-surface-hover overflow-hidden flex items-center justify-center shrink-0">
                            {d.avatarPath ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={`/api/fleet/driver-avatar?driverId=${d.id}`} alt="" className="h-full w-full object-cover" />
                            ) : (
                              <Users className="h-4 w-4 text-muted-foreground" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="truncate">{d.fullName}</div>
                            <div className="text-[10px] text-brand font-medium">{formatDriverRating(d.rating)}</div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pr-3 max-w-0 truncate">{driverVehicleLabel(d)}</td>
                      <td className="py-2 pr-3 max-w-0 truncate">{driverTrailerLabel(d)}</td>
                      <td className="py-2 pr-3 text-xs max-w-0 truncate">{driverPassportData(d)}</td>
                      <td className="py-2 pr-3 text-xs max-w-0 truncate">{maskPhone(driverPhones(d).split(",")[0]?.trim() || d.phone)}</td>
                      <td className={`py-2 pr-3 text-xs whitespace-nowrap ${licenseCellClass(licenseStatus)}`}>
                        {formatLicenseExpiry(license?.expiryDate)}
                        {licenseStatus === "soon" && <span className="block text-[10px]">Менее 45 дней</span>}
                        {licenseStatus === "expired" && <span className="block text-[10px]">Истёк</span>}
                      </td>
                      <td className="py-2 pr-3">
                        <Badge status={d.status || "active"} label={getDriverStatusLabel(d.status)} />
                      </td>
                      <td className="py-2" onClick={(e) => e.stopPropagation()}>
                        <div className="flex gap-1">
                          <button
                            type="button"
                            className="p-2 rounded-lg text-brand hover:bg-brand/10"
                            title="Редактировать"
                            onClick={() => setEditingDriver(d)}
                          >
                            <Pencil size={16} />
                          </button>
                          <button
                            type="button"
                            className="p-2 rounded-lg text-red-500 hover:bg-red-500/10 disabled:opacity-40"
                            title="Удалить"
                            disabled={deletingId === d.id}
                            onClick={() => deleteDriver(d.id)}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );})}
                </tbody>
              </table>
            </div>
            {!drivers.length && <EmptyState title="Добавьте водителей" icon={<Users className="h-10 w-10 text-brand/50" />} />}
          </TableCard>
        </>
      ) : tab === "fleet" && fleetSubTab === "trucks" ? (
        <TableCard tableId="fleet-trucks" title="Автомобили" defaultFontSize={12}>
          <div className="overflow-x-auto">
            <table
              data-table-id="fleet-trucks"
              className="w-full table-fixed min-w-[860px]"
              style={{ fontSize: `${truckFont.fontSizePx}px` }}
            >
              <colgroup>
                {Object.entries(truckCols.widths).map(([k, pct]) => (
                  <col key={k} style={{ width: `${pct}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <ResizableTh colKey="name" width={truckCols.widths.name} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Название</ResizableTh>
                  <ResizableTh colKey="trailer" width={truckCols.widths.trailer} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Прицеп</ResizableTh>
                  <ResizableTh colKey="status" width={truckCols.widths.status} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Статус</ResizableTh>
                  <ResizableTh colKey="ownership" width={truckCols.widths.ownership} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Вид собственности</ResizableTh>
                  <ResizableTh colKey="type" width={truckCols.widths.type} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Тип</ResizableTh>
                  <ResizableTh colKey="group" width={truckCols.widths.group} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Группа</ResizableTh>
                  <ResizableTh colKey="driver" width={truckCols.widths.driver} onResizeStart={truckCols.startResize} className="pb-3 pr-3">Водитель</ResizableTh>
                  <ResizableTh colKey="actions" width={truckCols.widths.actions} onResizeStart={truckCols.startResize} className="pb-3">···</ResizableTh>
                </tr>
              </thead>
              <tbody>
                {trucks.filter(matchVehicle).map((v) => (
                  <tr
                    key={v.id}
                    className="border-b border-border/50 hover:bg-surface-hover/50 align-top cursor-pointer"
                    onClick={() => setVehicleModal({ kind: "truck", mode: "view", vehicle: v })}
                  >
                    <td className="py-3 pr-3 font-medium">{vehicleName(v)}</td>
                    <td className="py-3 pr-3">{v.assignedTrailer ? vehicleName(v.assignedTrailer as FleetVehicle) : "Не назначен"}</td>
                    <td className="py-3 pr-3"><Badge status={v.fleetStatus || "active"} label={getFleetStatusLabel(v.fleetStatus)} /></td>
                    <td className="py-3 pr-3">{getOwnershipLabel(v.ownershipType)}</td>
                    <td className="py-3 pr-3">{getBodyTypeLabel(v.bodyType, "truck")}</td>
                    <td className="py-3 pr-3">{v.vehicleGroup || "—"}</td>
                    <td className="py-3 pr-3">{v.driver?.fullName || "Не назначен"}</td>
                    <td className="py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="rounded-lg p-2 text-brand hover:bg-brand/10"
                          title="Редактировать"
                          onClick={() => setVehicleModal({ kind: "truck", mode: "edit", vehicle: v })}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="rounded-lg p-2 text-red-500 hover:bg-red-500/10 disabled:opacity-40"
                          title="Удалить"
                          disabled={deletingId === v.id}
                          onClick={() => deleteVehicle(v.id, "truck")}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!trucks.length && <p className="text-muted-foreground py-8 text-center">Добавьте транспортные средства</p>}
          </div>
        </TableCard>
      ) : (
        <TableCard tableId="fleet-trailers" title="Список прицепов" defaultFontSize={12}>
          <div className="overflow-x-auto">
            <table
              data-table-id="fleet-trailers"
              className="w-full table-fixed min-w-[860px]"
              style={{ fontSize: `${trailerFont.fontSizePx}px` }}
            >
              <colgroup>
                {Object.entries(trailerCols.widths).map(([k, pct]) => (
                  <col key={k} style={{ width: `${pct}%` }} />
                ))}
              </colgroup>
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <ResizableTh colKey="name" width={trailerCols.widths.name} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Название</ResizableTh>
                  <ResizableTh colKey="coupled" width={trailerCols.widths.coupled} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Сцеплен с ТС</ResizableTh>
                  <ResizableTh colKey="status" width={trailerCols.widths.status} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Статус</ResizableTh>
                  <ResizableTh colKey="ownership" width={trailerCols.widths.ownership} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Вид собственности</ResizableTh>
                  <ResizableTh colKey="type" width={trailerCols.widths.type} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Тип</ResizableTh>
                  <ResizableTh colKey="group" width={trailerCols.widths.group} onResizeStart={trailerCols.startResize} className="pb-3 pr-3">Группа</ResizableTh>
                  <ResizableTh colKey="actions" width={trailerCols.widths.actions} onResizeStart={trailerCols.startResize} className="pb-3">···</ResizableTh>
                </tr>
              </thead>
              <tbody>
                {trailers.filter(matchVehicle).map((v) => (
                  <tr
                    key={v.id}
                    className="border-b border-border/50 hover:bg-surface-hover/50 align-top cursor-pointer"
                    onClick={() => setVehicleModal({ kind: "trailer", mode: "view", vehicle: v })}
                  >
                    <td className="py-3 pr-3 font-medium">{vehicleName(v)}</td>
                    <td className="py-3 pr-3">
                      {v.coupledTruck ? (v.coupledTruck.displayName || v.coupledTruck.truckNumber) : "—"}
                    </td>
                    <td className="py-3 pr-3"><Badge status={v.fleetStatus || "active"} label={getFleetStatusLabel(v.fleetStatus)} /></td>
                    <td className="py-3 pr-3">{getOwnershipLabel(v.ownershipType)}</td>
                    <td className="py-3 pr-3">{getBodyTypeLabel(v.bodyType, "trailer")}</td>
                    <td className="py-3 pr-3">{v.vehicleGroup || "—"}</td>
                    <td className="py-3" onClick={(e) => e.stopPropagation()}>
                      <div className="flex gap-1">
                        <button
                          type="button"
                          className="rounded-lg p-2 text-brand hover:bg-brand/10"
                          title="Редактировать"
                          onClick={() => setVehicleModal({ kind: "trailer", mode: "edit", vehicle: v })}
                        >
                          <Pencil size={16} />
                        </button>
                        <button
                          type="button"
                          className="rounded-lg p-2 text-red-500 hover:bg-red-500/10 disabled:opacity-40"
                          title="Удалить"
                          disabled={deletingId === v.id}
                          onClick={() => deleteVehicle(v.id, "trailer")}
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!trailers.length && <p className="text-muted-foreground py-8 text-center">Добавьте прицепы</p>}
          </div>
        </TableCard>
      )}

      {creatingDriver && (
        <ResizableModal
          open
          onClose={() => setCreatingDriver(false)}
          title="Добавить водителя"
          storageKey="driver-form"
        >
          <DriverForm
            mode="create"
            trucks={trucks.map((v) => ({ id: v.id, displayName: v.displayName, truckNumber: v.truckNumber, makeModel: v.makeModel }))}
            trailers={trailers.map((t) => ({ id: t.id, displayName: t.displayName, truckNumber: t.truckNumber, trailerNumber: t.trailerNumber }))}
            onSaved={() => { setCreatingDriver(false); refresh(); }}
            onCancel={() => setCreatingDriver(false)}
          />
        </ResizableModal>
      )}

      {editingDriver && (
        <ResizableModal
          open
          onClose={() => setEditingDriver(null)}
          title="Редактирование водителя"
          subtitle={editingDriver.fullName}
          storageKey="driver-form"
        >
          <DriverForm
            mode="edit"
            driverId={editingDriver.id}
            driver={editingDriver}
            trucks={trucks.map((v) => ({ id: v.id, displayName: v.displayName, truckNumber: v.truckNumber, makeModel: v.makeModel }))}
            trailers={trailers.map((t) => ({ id: t.id, displayName: t.displayName, truckNumber: t.truckNumber, trailerNumber: t.trailerNumber }))}
            onSaved={() => { setEditingDriver(null); refresh(); }}
            onCancel={() => setEditingDriver(null)}
          />
        </ResizableModal>
      )}

      {vehicleModal && (
        <VehicleCard
          vehicle={vehicleModal.mode !== "create" ? vehicleModal.vehicle : null}
          vehicleKind={vehicleModal.kind}
          mode={vehicleModal.mode === "create" ? "create" : vehicleModal.mode}
          trailers={trailers.map((t) => ({ id: t.id, displayName: t.displayName, truckNumber: t.truckNumber }))}
          onClose={() => setVehicleModal(null)}
          onSaved={() => { setVehicleModal(null); refresh(); }}
        />
      )}
    </div>
  );
}
