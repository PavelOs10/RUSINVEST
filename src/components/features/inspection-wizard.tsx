"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  ChevronDown,
  MapPin,
  X,
} from "lucide-react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { cn } from "@/lib/utils";
import { maskPlateRu } from "@/lib/formatters";
import {
  DRIVER_CONFIRMATION_TEXT,
  INSPECTION_ITEM_PRIORITIES,
  formatKm,
  inspectionTypeLabel,
} from "@/lib/inspection-options";
import { ALL_TIRE_POSITIONS } from "@/lib/tire-options";

export type WizardItem = {
  id: string;
  groupKey: string;
  groupLabel: string;
  code: string;
  label: string;
  result: string;
  note: string | null;
  priority: string | null;
  isTireRelated: boolean;
  photoRequired: boolean;
  photoRequiredOnCritical: boolean;
  allowPhotoException: boolean;
  hint?: string;
  answerType?: string;
  required?: boolean;
  allowNA?: boolean;
  criticalOnRemark?: boolean;
  photoRule?: string;
  commentRule?: string;
  unit?: string;
  tireId: string | null;
  wheelPosition: string | null;
  treadDepthMm: number | null;
  pressureBar: number | null;
  temperatureC: number | null;
  pressureManual: boolean;
  createProblem: boolean;
  photos: Array<{ id: string; url: string; fileName: string }>;
};

export type WizardInspection = {
  id: string;
  title: string;
  type: string;
  typeLabel?: string;
  lifecycle?: string;
  startedAt: string | null;
  odometerKm: number | null;
  odometerManual: boolean;
  vehicle: { id: string; truckNumber: string; title: string } | null;
  trailer: { id: string; truckNumber: string; title: string } | null;
  driver: { fullName: string } | null;
  performedByName: string | null;
  trip: { number?: string | null; route?: string | null } | null;
  items: WizardItem[];
};

function toneOf(result: string) {
  if (result === "ok") return "ok";
  if (result === "remark") return "remark";
  if (result === "critical") return "critical";
  if (result === "skipped") return "pending";
  return "pending";
}

function groupTone(items: WizardItem[]) {
  if (items.some((i) => i.result === "critical")) return "critical";
  if (items.some((i) => i.result === "remark")) return "remark";
  if (items.length && items.every((i) => i.result === "ok")) return "ok";
  return "pending";
}

const TONE: Record<string, string> = {
  ok: "bg-emerald-50 text-emerald-800 border-emerald-200",
  remark: "bg-amber-50 text-amber-800 border-amber-200",
  critical: "bg-red-50 text-red-700 border-red-200",
  pending: "bg-slate-50 text-slate-600 border-slate-200",
};

export function InspectionWizard({
  inspection,
  tires,
  onClose,
  onReload,
}: {
  inspection: WizardInspection;
  tires: Array<{ id: string; number: string; positionCode: string | null; vehicleId: string | null; pressureBar: number | null; currentTreadMm: number | null }>;
  onClose: () => void;
  onReload: (next: WizardInspection) => void;
}) {
  const [items, setItems] = useState(inspection.items);
  const [openGroup, setOpenGroup] = useState(inspection.items[0]?.groupKey || "");
  const [openItem, setOpenItem] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [odometerKm, setOdometerKm] = useState(inspection.odometerKm != null ? String(Math.round(inspection.odometerKm)) : "");
  const [odometerManual, setOdometerManual] = useState(inspection.odometerManual);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [geo, setGeo] = useState<{ lat: number; lng: number } | null>(null);
  const startedAt = useRef(inspection.startedAt || new Date().toISOString());
  const fileRef = useRef<HTMLInputElement>(null);
  const photoItemId = useRef<string | null>(null);
  const draftRestored = useRef(false);
  const [draftReady, setDraftReady] = useState(false);
  const [createRemarkProblems, setCreateRemarkProblems] = useState(false);

  useEffect(() => {
    if (draftRestored.current) {
      setItems((list) => {
        const byId = new Map(list.map((i) => [i.id, i]));
        return inspection.items.map((it) => {
          const local = byId.get(it.id);
          return local ? { ...it, ...local, photos: it.photos } : it;
        });
      });
      return;
    }
    const key = `inspection-draft-${inspection.id}`;
    const raw = typeof window !== "undefined" ? localStorage.getItem(key) : null;
    if (raw) {
      try {
        const draft = JSON.parse(raw) as {
          items?: WizardItem[];
          odometerKm?: string;
          odometerManual?: boolean;
          startedAt?: string;
        };
        if (Array.isArray(draft.items) && draft.items.length) {
          const byId = new Map(draft.items.map((i) => [i.id, i]));
          setItems(
            inspection.items.map((it) => {
              const saved = byId.get(it.id);
              return saved ? { ...it, ...saved, photos: it.photos } : it;
            })
          );
        }
        if (draft.odometerKm) setOdometerKm(draft.odometerKm);
        if (draft.odometerManual) setOdometerManual(true);
        if (draft.startedAt) startedAt.current = draft.startedAt;
      } catch {
        setItems(inspection.items);
      }
    } else {
      setItems(inspection.items);
    }
    draftRestored.current = true;
    setDraftReady(true);
  }, [inspection]);

  useEffect(() => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => setGeo({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => undefined,
      { maximumAge: 60_000, timeout: 4000 }
    );
  }, []);

  useEffect(() => {
    if (!draftReady) return;
    const key = `inspection-draft-${inspection.id}`;
    const payload = { items, odometerKm, odometerManual, startedAt: startedAt.current, savedAt: new Date().toISOString() };
    localStorage.setItem(key, JSON.stringify(payload));
  }, [items, odometerKm, odometerManual, inspection.id, draftReady]);

  const groups = useMemo(() => {
    const map = new Map<string, { key: string; label: string; items: WizardItem[] }>();
    for (const item of items) {
      const g = map.get(item.groupKey) || { key: item.groupKey, label: item.groupLabel, items: [] };
      g.items.push(item);
      map.set(item.groupKey, g);
    }
    return [...map.values()];
  }, [items]);

  const stats = {
    total: items.length,
    checked: items.filter((i) => i.result !== "pending").length,
    ok: items.filter((i) => i.result === "ok").length,
    remarks: items.filter((i) => i.result === "remark").length,
    critical: items.filter((i) => i.result === "critical").length,
    skipped: items.filter((i) => i.result === "skipped").length,
  };

  function patch(id: string, next: Partial<WizardItem>) {
    setItems((list) => list.map((i) => (i.id === id ? { ...i, ...next } : i)));
  }

  function markGroupOk(key: string) {
    setItems((list) => list.map((i) => (i.groupKey === key && i.result === "pending" ? { ...i, result: "ok" } : i)));
    const rest = groups.filter((g) => g.key !== key && g.items.some((i) => i.result === "pending"));
    if (rest[0]) setOpenGroup(rest[0].key);
  }

  async function persist(extra?: Record<string, unknown>) {
    const res = await fetch(`/api/driver-inspections/${inspection.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "save",
        odometerKm: odometerKm ? Number(odometerKm) : null,
        odometerManual,
        geoLat: geo?.lat,
        geoLng: geo?.lng,
        items: items.map((i) => ({
          id: i.id,
          result: i.result,
          note: i.note,
          priority: i.priority,
          tireId: i.tireId,
          wheelPosition: i.wheelPosition,
          treadDepthMm: i.treadDepthMm,
          pressureBar: i.pressureBar,
          temperatureC: i.temperatureC,
          pressureManual: i.pressureManual,
          createProblem: i.createProblem || i.result === "critical",
        })),
        ...extra,
      }),
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Не удалось сохранить");
    if (json.inspection) onReload(json.inspection);
    return json;
  }

  async function uploadPhoto(itemId: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("itemId", itemId);
    fd.append("capturedAt", new Date().toISOString());
    const res = await fetch(`/api/driver-inspections/${inspection.id}/photos`, { method: "POST", body: fd });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error || "Не удалось загрузить фото");
    if (json.inspection) {
      onReload(json.inspection);
      setItems(json.inspection.items);
    }
  }

  async function finish() {
    setError("");
    const unfinished = items.filter((i) => {
      if (i.result === "skipped") return i.required !== false && !i.allowNA;
      if (i.required === false) return false;
      if (i.answerType === "number") return i.note == null && i.treadDepthMm == null && i.pressureBar == null && i.result === "pending";
      if (i.answerType === "text") return !String(i.note || "").trim() && i.result === "pending";
      return i.result === "pending";
    });
    if (unfinished.length) {
      setError(`Не отмечены пункты: ${unfinished.map((p) => p.label).join(", ")}`);
      return;
    }
    if (!confirmed) {
      setError("Подтвердите, что осмотр выполнен лично");
      return;
    }
    const missingComment = items.find((i) => {
      const remark = i.result === "remark" || i.result === "critical";
      return (i.commentRule === "always" || (i.commentRule === "on_remark" && remark)) && !String(i.note || "").trim() && i.result !== "skipped";
    });
    if (missingComment) {
      setError(`Для «${missingComment.label}» нужен комментарий`);
      setOpenItem(missingComment.id);
      setOpenGroup(missingComment.groupKey);
      return;
    }
    const missingPhoto = items.find((i) => {
      if (i.result === "skipped" || i.photos.length || i.allowPhotoException) return false;
      const remark = i.result === "remark" || i.result === "critical";
      return (
        i.photoRequired ||
        i.photoRule === "always" ||
        (i.photoRule === "on_remark" && remark) ||
        (i.result === "critical" && i.photoRequiredOnCritical)
      );
    });
    if (missingPhoto) {
      setError(`Для «${missingPhoto.label}» нужна фотография`);
      setOpenItem(missingPhoto.id);
      setOpenGroup(missingPhoto.groupKey);
      return;
    }
    setSaving(true);
    try {
      await persist();
      const res = await fetch(`/api/driver-inspections/${inspection.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "complete",
          confirmed: true,
          createRemarkProblems: createRemarkProblems && items.some((i) => i.result === "remark"),
          completedAt: new Date().toISOString(),
          clientCreatedAt: startedAt.current,
          odometerKm: odometerKm ? Number(odometerKm) : null,
          odometerManual,
          geoLat: geo?.lat,
          geoLng: geo?.lng,
          items: items.map((i) => ({
            id: i.id,
            result: i.result,
            note: i.note,
            priority: i.priority,
            tireId: i.tireId,
            wheelPosition: i.wheelPosition,
            treadDepthMm: i.treadDepthMm,
            pressureBar: i.pressureBar,
            temperatureC: i.temperatureC,
            createProblem: i.result === "critical" || i.createProblem,
          })),
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Не удалось завершить");
      localStorage.removeItem(`inspection-draft-${inspection.id}`);
      onReload(json.inspection);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex justify-center bg-black/50 p-0 sm:p-4">
      <div className="flex h-full w-full max-w-md flex-col overflow-hidden bg-surface shadow-2xl sm:h-[min(92vh,860px)] sm:rounded-3xl">
        <header className="shrink-0 border-b border-border bg-nav-bg px-4 py-3 text-nav-text">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs uppercase tracking-wide text-nav-text/70">
                {inspectionTypeLabel(inspection.type)}
              </div>
              <h2 className="text-lg font-semibold">{inspection.performedByName || inspection.driver?.fullName}</h2>
              <p className="mt-1 text-sm text-nav-text/80">
                {inspection.vehicle ? `${inspection.vehicle.title.replace(inspection.vehicle.truckNumber, "").trim() || "ТС"} · ${maskPlateRu(inspection.vehicle.truckNumber)}` : "ТС не выбрано"}
                {inspection.trailer ? ` · ${maskPlateRu(inspection.trailer.truckNumber)}` : ""}
              </p>
              {inspection.trip && (
                <p className="text-xs text-nav-text/70">
                  {inspection.trip.number ? `${inspection.trip.number} · ` : ""}
                  {inspection.trip.route}
                </p>
              )}
            </div>
            <button type="button" className="rounded-full p-2 hover:bg-white/10" onClick={onClose} aria-label="Закрыть">
              <X size={18} />
            </button>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <Input
              label=""
              type="number"
              value={odometerKm}
              onChange={(e) => {
                setOdometerKm(e.target.value);
                setOdometerManual(true);
              }}
              className="min-w-0 flex-1 bg-white/95 text-foreground"
              placeholder="Пробег, км"
            />
            {geo && (
              <span className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-2 text-xs">
                <MapPin size={12} /> GPS
              </span>
            )}
          </div>
          {odometerManual && <p className="mt-1 text-[11px] text-nav-text/70">Пробег внесён вручную</p>}
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
            <div className="h-full bg-emerald-400" style={{ width: `${stats.total ? (stats.checked / stats.total) * 100 : 0}%` }} />
          </div>
          <p className="mt-1 text-[11px] text-nav-text/70">
            {stats.checked}/{stats.total} пунктов
          </p>
        </header>

        <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
          <div className="space-y-2">
            {groups.map((g, idx) => {
              const tone = groupTone(g.items);
              const open = openGroup === g.key;
              return (
                <section key={g.key} className={cn("overflow-hidden rounded-2xl border", TONE[tone])}>
                  <div className="flex items-stretch">
                    <button
                      type="button"
                      className="flex min-w-0 flex-1 items-center gap-3 px-3 py-3 text-left"
                      onClick={() => setOpenGroup(open ? "" : g.key)}
                    >
                      <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white/70 text-xs font-bold">
                        {idx + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-semibold">{g.label}</span>
                        <span className="text-xs opacity-80">
                          {tone === "ok" ? "В норме" : tone === "critical" ? "Критическая проблема" : tone === "remark" ? "Есть замечание" : "Не проверен"}
                        </span>
                      </span>
                      <ChevronDown size={16} className={cn("shrink-0 transition", open && "rotate-180")} />
                    </button>
                    <button
                      type="button"
                      className="shrink-0 border-l border-black/5 px-3 text-xs font-semibold hover:bg-white/40"
                      onClick={() => markGroupOk(g.key)}
                    >
                      В норме
                    </button>
                  </div>
                  {open && (
                    <div className="space-y-2 border-t border-black/5 bg-white/70 p-2">
                      {g.items.map((item) => {
                        const expanded = openItem === item.id || item.result === "remark" || item.result === "critical";
                        return (
                          <div key={item.id} className="rounded-xl border border-border bg-surface p-3">
                            <p className="mb-1 text-sm font-medium">{item.label}</p>
                            {item.hint ? <p className="mb-2 text-xs text-muted-foreground">{item.hint}</p> : null}
                            {item.answerType === "number" || item.answerType === "text" ? (
                              <div className="space-y-2">
                                {item.answerType === "number" ? (
                                  <Input
                                    label={item.unit ? `Значение, ${item.unit}` : "Значение"}
                                    type="number"
                                    value={item.note || ""}
                                    onChange={(e) => patch(item.id, { note: e.target.value, result: e.target.value ? "ok" : "pending" })}
                                  />
                                ) : (
                                  <Textarea
                                    label="Ответ"
                                    value={item.note || ""}
                                    onChange={(e) => patch(item.id, { note: e.target.value, result: e.target.value.trim() ? "ok" : "pending" })}
                                    rows={2}
                                  />
                                )}
                                {item.allowNA && (
                                  <button
                                    type="button"
                                    className={cn("rounded-xl border px-2 py-1.5 text-xs", item.result === "skipped" ? TONE.pending : "border-border")}
                                    onClick={() => patch(item.id, { result: item.result === "skipped" ? "pending" : "skipped" })}
                                  >
                                    Не применимо
                                  </button>
                                )}
                              </div>
                            ) : (
                            <div className={cn("grid gap-1.5", item.allowNA || item.criticalOnRemark === false ? "grid-cols-2" : "grid-cols-3")}>
                              {(
                                [
                                  ["ok", "Исправно"],
                                  ["remark", "Есть замечание"],
                                  ...(item.criticalOnRemark === false ? [] : [["critical", "Критично"] as const]),
                                  ...(item.allowNA ? [["skipped", "Не применимо"] as const] : []),
                                ] as Array<readonly [string, string]>
                              ).map(([value, label]) => (
                                <button
                                  key={value}
                                  type="button"
                                  onClick={() => {
                                    patch(item.id, {
                                      result: value,
                                      priority: value === "critical" ? "critical" : value === "remark" ? item.priority || "medium" : null,
                                    });
                                    setOpenItem(value === "ok" ? null : item.id);
                                  }}
                                  className={cn(
                                    "rounded-xl border px-2 py-2.5 text-xs font-semibold",
                                    item.result === value ? TONE[toneOf(value)] : "border-border bg-surface-hover/40 text-muted-foreground"
                                  )}
                                >
                                  {label}
                                </button>
                              ))}
                            </div>
                            )}
                            {expanded && item.result !== "ok" && item.result !== "pending" && item.result !== "skipped" && (
                              <div className="mt-3 space-y-2">
                                <Textarea
                                  label="Описание"
                                  value={item.note || ""}
                                  onChange={(e) => patch(item.id, { note: e.target.value })}
                                  rows={2}
                                />
                                {item.result === "remark" && (
                                  <Select
                                    label="Приоритет"
                                    options={INSPECTION_ITEM_PRIORITIES.filter((p) => p.value !== "critical").map((p) => ({
                                      value: p.value,
                                      label: p.label,
                                    }))}
                                    value={item.priority || "medium"}
                                    onChange={(e) => patch(item.id, { priority: e.target.value })}
                                  />
                                )}
                                {item.isTireRelated && (
                                  <div className="grid grid-cols-2 gap-2">
                                    <Select
                                      label="Позиция колеса"
                                      options={[
                                        { value: "", label: "—" },
                                        ...ALL_TIRE_POSITIONS.map((p) => ({ value: p.code, label: p.label })),
                                      ]}
                                      value={item.wheelPosition || ""}
                                      onChange={(e) => patch(item.id, { wheelPosition: e.target.value || null })}
                                    />
                                    <Select
                                      label="Шина"
                                      options={[
                                        { value: "", label: "—" },
                                        ...tires.map((t) => ({
                                          value: t.id,
                                          label: `${t.number}${t.positionCode ? ` · ${t.positionCode}` : ""}`,
                                        })),
                                      ]}
                                      value={item.tireId || ""}
                                      onChange={(e) => patch(item.id, { tireId: e.target.value || null })}
                                    />
                                    <Input
                                      label="Протектор, мм"
                                      type="number"
                                      value={item.treadDepthMm ?? ""}
                                      onChange={(e) => patch(item.id, { treadDepthMm: e.target.value ? Number(e.target.value) : null })}
                                    />
                                    <Input
                                      label="Давление, бар"
                                      type="number"
                                      value={item.pressureBar ?? ""}
                                      onChange={(e) =>
                                        patch(item.id, {
                                          pressureBar: e.target.value ? Number(e.target.value) : null,
                                          pressureManual: true,
                                        })
                                      }
                                    />
                                  </div>
                                )}
                                <div className="flex flex-wrap gap-2">
                                  {item.photos.map((p) => (
                                    // eslint-disable-next-line @next/next/no-img-element
                                    <img key={p.id} src={p.url} alt="" className="h-16 w-16 rounded-lg object-cover" />
                                  ))}
                                  <button
                                    type="button"
                                    className="flex h-16 w-16 items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground"
                                    onClick={() => {
                                      photoItemId.current = item.id;
                                      fileRef.current?.click();
                                    }}
                                  >
                                    <Camera size={18} />
                                  </button>
                                </div>
                                {(item.photoRequired || item.result === "critical") && item.photos.length === 0 && (
                                  <p className="text-xs text-red-600">
                                    {item.photoRequired ? "Фото обязательно для этого пункта" : "Фото обязательно для критической проблемы"}
                                  </p>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </div>

        <footer className="shrink-0 space-y-3 border-t border-border bg-surface px-4 py-3">
          <div className="grid grid-cols-4 gap-2 text-center text-xs">
            <div>
              <div className="text-lg font-bold">{stats.checked}/{stats.total}</div>
              <div className="text-muted-foreground">Проверено</div>
            </div>
            <div>
              <div className="text-lg font-bold text-emerald-700">{stats.ok}</div>
              <div className="text-muted-foreground">В норме</div>
            </div>
            <div>
              <div className="text-lg font-bold text-amber-700">{stats.remarks}</div>
              <div className="text-muted-foreground">Замечаний</div>
            </div>
            <div>
              <div className="text-lg font-bold text-red-700">{stats.critical}</div>
              <div className="text-muted-foreground">Критических</div>
            </div>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            <span>{DRIVER_CONFIRMATION_TEXT}</span>
          </label>
          {error && <p className="text-sm text-red-600">{error}</p>}
          {stats.remarks > 0 && (
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-1"
                checked={createRemarkProblems}
                onChange={(e) => setCreateRemarkProblems(e.target.checked)}
              />
              <span>Создать связанные проблемы по замечаниям</span>
            </label>
          )}
          {stats.critical > 0 && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
              Критическая проблема автоматически создаст запись в «Проблемах» и запрет эксплуатации ТС.
            </div>
          )}
          <Button
            className="w-full"
            variant={stats.critical > 0 ? "danger" : "primary"}
            size="lg"
            disabled={saving}
            onClick={finish}
          >
            <Check size={16} /> Завершить осмотр
          </Button>
        </footer>
        <input
          ref={fileRef}
          type="file"
          accept="image/*,video/*"
          capture="environment"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            const itemId = photoItemId.current;
            e.target.value = "";
            if (!file || !itemId) return;
            try {
              await persist();
              await uploadPhoto(itemId, file);
            } catch (err) {
              setError(err instanceof Error ? err.message : "Не удалось прикрепить фото");
            }
          }}
        />
      </div>
    </div>
  );
}
