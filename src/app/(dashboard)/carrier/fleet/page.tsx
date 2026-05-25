"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Eye, Users } from "lucide-react";
import { Button, Input, Select, Badge, Tabs, Card, EmptyState, LoadingSpinner } from "@/components/ui";
import { DriverCard } from "@/components/features/driver-card";
import { VehicleCard } from "@/components/features/vehicle-card";
import {
  getFleetStatusLabel,
  getOwnershipLabel,
  getBodyTypeLabel,
  FLEET_STATUS_OPTIONS,
  type FleetVehicle,
} from "@/lib/fleet-options";

type TabId = "drivers" | "fleet";
type FleetSubTab = "trucks" | "trailers";

type DriverRow = {
  id: string;
  fullName: string;
  phone: string;
  licenseNumber?: string | null;
  status: string;
  currentLocation?: string | null;
  assignedVehicleId?: string | null;
  vehicle?: { id: string; displayName?: string | null; truckNumber: string; assignedTrailerId?: string | null } | null;
};

type VehicleModal =
  | { kind: "truck" | "trailer"; mode: "create" }
  | { kind: "truck" | "trailer"; mode: "view" | "edit"; vehicle: FleetVehicle };

export default function CarrierFleetPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabId>("drivers");
  const [fleetSubTab, setFleetSubTab] = useState<FleetSubTab>("trucks");
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("");
  const [filterGroup, setFilterGroup] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [data, setData] = useState<{ vehicles: FleetVehicle[]; drivers: DriverRow[] } | null>(null);
  const [selectedDriver, setSelectedDriver] = useState<DriverRow | null>(null);
  const [vehicleModal, setVehicleModal] = useState<VehicleModal | null>(null);

  useEffect(() => {
    fetch("/api/fleet").then((r) => r.json()).then(setData);
  }, []);

  async function refresh() {
    const res = await fetch("/api/fleet");
    setData(await res.json());
    router.refresh();
  }

  async function addDriver(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const res = await fetch("/api/fleet", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        type: "driver",
        fullName: fd.get("fullName"),
        phone: fd.get("phone"),
        licenseNumber: fd.get("licenseNumber"),
        assignedVehicleId: fd.get("assignedVehicleId") || null,
      }),
    });
    const driver = await res.json();
    const scan = fd.get("licenseScan") as File | null;
    if (scan && scan.size > 0 && driver?.id) {
      const docFd = new FormData();
      docFd.append("file", scan);
      docFd.append("entityType", "company");
      docFd.append("entityId", driver.id);
      docFd.append("documentType", "additional_charge_doc");
      await fetch("/api/documents", { method: "POST", body: docFd });
    }
    refresh();
  }

  if (!data) return <LoadingSpinner />;

  const trucks = data.vehicles.filter((v) => v.vehicleKind !== "trailer");
  const trailers = data.vehicles.filter((v) => v.vehicleKind === "trailer");
  const groups = [...new Set(data.vehicles.map((v) => v.vehicleGroup).filter(Boolean))] as string[];
  const bodyTypeOptions = fleetSubTab === "trailers"
    ? [...new Set(trailers.map((v) => v.bodyType).filter(Boolean))] as string[]
    : [...new Set(trucks.map((v) => v.bodyType).filter(Boolean))] as string[];

  function openAdd() {
    if (tab === "drivers") return;
    setVehicleModal({ kind: fleetSubTab === "trailers" ? "trailer" : "truck", mode: "create" });
  }

  function vehicleName(v: FleetVehicle) {
    return v.displayName || v.truckNumber;
  }

  const q = search.toLowerCase();
  const matchVehicle = (v: FleetVehicle) => {
    const name = String(v.displayName || v.truckNumber || "").toLowerCase();
    if (q && !name.includes(q) && !v.truckNumber.toLowerCase().includes(q)) return false;
    if (filterGroup && v.vehicleGroup !== filterGroup) return false;
    if (filterStatus && v.fleetStatus !== filterStatus) return false;
    if (filterType && v.bodyType !== filterType) return false;
    return true;
  };

  const filterDriver = (d: DriverRow) =>
    !q || d.fullName.toLowerCase().includes(q) || d.phone.includes(q);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <h1 className="text-2xl font-bold">Автопарк</h1>
        {tab === "fleet" && (
          <Button variant="accent" onClick={openAdd}>+ Добавить {fleetSubTab === "trailers" ? "прицеп" : "ТС"}</Button>
        )}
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
        <Card>
          <div className="flex flex-wrap items-end gap-2">
            <Input placeholder="Название" value={search} onChange={(e) => setSearch(e.target.value)} className="min-w-[140px]" />
            <Select
              label="Тип"
              options={[{ value: "", label: "Все" }, ...bodyTypeOptions.map((t) => ({ value: t, label: getBodyTypeLabel(t, fleetSubTab === "trailers" ? "trailer" : "truck") }))]}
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
          <Card title="Добавить водителя">
            <form onSubmit={addDriver} className="grid gap-4 sm:grid-cols-2">
              <Input name="fullName" label="ФИО" required />
              <Input name="phone" label="Телефон" required />
              <Input name="licenseNumber" label="Номер ВУ" />
              <Select
                name="assignedVehicleId"
                label="Транспортное средство"
                options={[
                  { value: "", label: "Не назначено" },
                  ...trucks.map((v) => ({ value: v.id, label: String(vehicleName(v)) })),
                ]}
              />
              <Input name="licenseScan" label="Скан ВУ (необяз.)" type="file" accept="image/*,.pdf" className="sm:col-span-2" />
              <div className="sm:col-span-2">
                <Button type="submit" variant="accent">Сохранить</Button>
              </div>
            </form>
          </Card>
          <Card>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <th className="pb-3 pr-3">ФИО</th>
                  <th className="pb-3 pr-3">Телефон</th>
                  <th className="pb-3 pr-3">ВУ</th>
                  <th className="pb-3 pr-3">ТС</th>
                  <th className="pb-3">Статус</th>
                </tr>
              </thead>
              <tbody>
                {data.drivers.filter(filterDriver).map((d) => (
                  <tr
                    key={d.id}
                    className="border-b border-border/50 hover:bg-surface-hover/70 cursor-pointer"
                    onClick={() => setSelectedDriver(d)}
                  >
                    <td className="py-3 pr-3 font-medium">{d.fullName}</td>
                    <td className="py-3 pr-3">{d.phone}</td>
                    <td className="py-3 pr-3">{d.licenseNumber || "—"}</td>
                    <td className="py-3 pr-3">{d.vehicle?.displayName || d.vehicle?.truckNumber || "—"}</td>
                    <td className="py-3"><Badge status={d.status} label={d.status === "active" ? "Активен" : "Неактивен"} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!data.drivers.length && <EmptyState title="Добавьте водителей" icon={<Users className="h-10 w-10 text-brand/50" />} />}
          </Card>
        </>
      ) : tab === "fleet" && fleetSubTab === "trucks" ? (
        <Card title="Автомобили">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <th className="pb-3 pr-3">Название</th>
                  <th className="pb-3 pr-3">Прицеп</th>
                  <th className="pb-3 pr-3">Статус</th>
                  <th className="pb-3 pr-3">Вид собственности</th>
                  <th className="pb-3 pr-3">Тип</th>
                  <th className="pb-3 pr-3">Группа</th>
                  <th className="pb-3 pr-3">Водитель</th>
                  <th className="pb-3 w-20"></th>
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
                    <td className="py-3">
                      <button
                        type="button"
                        className="rounded-lg p-2 text-brand hover:bg-brand/10"
                        title="Просмотр"
                        onClick={(e) => { e.stopPropagation(); setVehicleModal({ kind: "truck", mode: "view", vehicle: v }); }}
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!trucks.length && <p className="text-muted-foreground py-8 text-center">Добавьте транспортные средства</p>}
          </div>
        </Card>
      ) : (
        <Card title="Список прицепов">
          <div className="overflow-x-auto">
            <table className="w-full text-sm min-w-[860px]">
              <thead>
                <tr className="border-b border-border text-muted-foreground text-left">
                  <th className="pb-3 pr-3">Название</th>
                  <th className="pb-3 pr-3">Сцеплен с ТС</th>
                  <th className="pb-3 pr-3">Статус</th>
                  <th className="pb-3 pr-3">Вид собственности</th>
                  <th className="pb-3 pr-3">Тип</th>
                  <th className="pb-3 pr-3">Группа</th>
                  <th className="pb-3 w-20"></th>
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
                    <td className="py-3">
                      <button
                        type="button"
                        className="rounded-lg p-2 text-brand hover:bg-brand/10"
                        title="Просмотр"
                        onClick={(e) => { e.stopPropagation(); setVehicleModal({ kind: "trailer", mode: "view", vehicle: v }); }}
                      >
                        <Eye size={16} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!trailers.length && <p className="text-muted-foreground py-8 text-center">Добавьте прицепы</p>}
          </div>
        </Card>
      )}

      {selectedDriver && (
        <DriverCard
          driver={selectedDriver}
          trucks={trucks.map((v) => ({
            id: v.id,
            displayName: v.displayName,
            truckNumber: v.truckNumber,
            assignedTrailerId: v.assignedTrailerId,
          }))}
          trailers={trailers.map((t) => ({ id: t.id, displayName: t.displayName, truckNumber: t.truckNumber }))}
          onClose={() => setSelectedDriver(null)}
          onSaved={() => { setSelectedDriver(null); refresh(); }}
        />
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
