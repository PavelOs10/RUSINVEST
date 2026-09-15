import type { InspectionAnswerType, InspectionRequireRule } from "@/lib/inspection-options";

export type TemplateItemSeed = {
  groupKey: string;
  groupLabel: string;
  code: string;
  label: string;
  appliesTo: "truck" | "trailer" | "both";
  category: string;
  isTireRelated?: boolean;
  photoRequired?: boolean;
  photoRequiredOnCritical?: boolean;
  allowPhotoException?: boolean;
  wheelPositionHint?: string;
  hint?: string;
  answerType?: InspectionAnswerType;
  required?: boolean;
  allowNA?: boolean;
  criticalOnRemark?: boolean;
  photoRule?: InspectionRequireRule;
  commentRule?: InspectionRequireRule;
  unit?: string;
};

export type TemplateItemMeta = {
  hint?: string;
  answerType?: InspectionAnswerType;
  required?: boolean;
  allowNA?: boolean;
  criticalOnRemark?: boolean;
  photoRule?: InspectionRequireRule;
  commentRule?: InspectionRequireRule;
  unit?: string;
  wheel?: string | null;
};

export function parseItemMeta(raw?: string | null, fallback?: Partial<TemplateItemSeed>): TemplateItemMeta {
  const base: TemplateItemMeta = {
    hint: fallback?.hint || "",
    answerType: fallback?.answerType || "state",
    required: fallback?.required !== false,
    allowNA: Boolean(fallback?.allowNA || fallback?.allowPhotoException),
    criticalOnRemark: fallback?.criticalOnRemark !== false && fallback?.answerType !== "number" && fallback?.answerType !== "text",
    photoRule: fallback?.photoRule || (fallback?.photoRequired ? "always" : "optional"),
    commentRule: fallback?.commentRule || "optional",
    unit: fallback?.unit || "",
    wheel: fallback?.wheelPositionHint || null,
  };
  if (!raw) return base;
  if (!raw.trim().startsWith("{")) return { ...base, wheel: raw };
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    return {
      hint: typeof parsed.hint === "string" ? parsed.hint : base.hint,
      answerType:
        parsed.answerType === "number" || parsed.answerType === "text" || parsed.answerType === "state"
          ? parsed.answerType
          : base.answerType,
      required: parsed.required === undefined ? base.required : Boolean(parsed.required),
      allowNA: parsed.allowNA === undefined ? base.allowNA : Boolean(parsed.allowNA),
      criticalOnRemark: parsed.criticalOnRemark === undefined ? base.criticalOnRemark : Boolean(parsed.criticalOnRemark),
      photoRule:
        parsed.photoRule === "always" || parsed.photoRule === "on_remark" || parsed.photoRule === "optional"
          ? parsed.photoRule
          : base.photoRule,
      commentRule:
        parsed.commentRule === "always" || parsed.commentRule === "on_remark" || parsed.commentRule === "optional"
          ? parsed.commentRule
          : base.commentRule,
      unit: typeof parsed.unit === "string" ? parsed.unit : base.unit,
      wheel: typeof parsed.wheel === "string" && parsed.wheel ? parsed.wheel : base.wheel,
    };
  } catch {
    return { ...base, wheel: raw };
  }
}

export function serializeItemMeta(meta: TemplateItemMeta, wheelFallback?: string | null) {
  const wheel = meta.wheel || wheelFallback || null;
  const payload = {
    v: 1,
    hint: meta.hint || "",
    answerType: meta.answerType || "state",
    required: meta.required !== false,
    allowNA: Boolean(meta.allowNA),
    criticalOnRemark: meta.answerType === "state" && meta.criticalOnRemark !== false,
    photoRule: meta.photoRule || "optional",
    commentRule: meta.commentRule || "optional",
    unit: meta.unit || "",
    wheel,
  };
  const isDefault =
    !payload.hint &&
    payload.answerType === "state" &&
    payload.required &&
    !payload.allowNA &&
    payload.criticalOnRemark &&
    payload.photoRule === "optional" &&
    payload.commentRule === "optional" &&
    !payload.unit;
  if (isDefault) return wheel;
  return JSON.stringify(payload);
}

export function expandTemplateItem<T extends { wheelPositionHint?: string | null; photoRequired?: boolean; photoRequiredOnCritical?: boolean; allowPhotoException?: boolean }>(
  item: T
) {
  const meta = parseItemMeta(item.wheelPositionHint, item as Partial<TemplateItemSeed>);
  return {
    ...item,
    hint: meta.hint || "",
    answerType: meta.answerType || "state",
    required: meta.required !== false,
    allowNA: Boolean(meta.allowNA),
    criticalOnRemark: meta.answerType === "state" && meta.criticalOnRemark !== false,
    photoRule: meta.photoRule || (item.photoRequired ? "always" : "optional"),
    commentRule: meta.commentRule || "optional",
    unit: meta.unit || "",
    wheelPositionHint: meta.wheel || null,
    photoRequired: (meta.photoRule || (item.photoRequired ? "always" : "optional")) === "always",
    photoRequiredOnCritical: meta.photoRule === "on_remark" || meta.photoRule === "always" || item.photoRequiredOnCritical !== false,
    allowPhotoException: Boolean(meta.allowNA || item.allowPhotoException),
    meta,
  };
}

/** 14 пунктов тягача + 12 пунктов полуприцепа = 26, как в примере ТЗ. */
export const DEFAULT_TRUCK_ITEMS: TemplateItemSeed[] = [
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_appearance", label: "Внешний вид и повреждения", appliesTo: "truck", category: "body" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_brakes", label: "Тормозная система", appliesTo: "truck", category: "brakes" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_steering", label: "Рулевое управление", appliesTo: "truck", category: "chassis" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_engine", label: "Двигатель", appliesTo: "truck", category: "engine" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_coupling", label: "Сцепное устройство", appliesTo: "truck", category: "chassis" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_electrical", label: "Электрика", appliesTo: "truck", category: "electrical" },
  { groupKey: "tractor", groupLabel: "Тягач", code: "tractor_equipment", label: "Оборудование и инструменты", appliesTo: "truck", category: "other" },
  { groupKey: "wheels", groupLabel: "Колёса", code: "truck_tires", label: "Шины и колёса", appliesTo: "truck", category: "tires", isTireRelated: true, wheelPositionHint: "STEER_L" },
  { groupKey: "wheels", groupLabel: "Колёса", code: "truck_pressure", label: "Давление шин", appliesTo: "truck", category: "tires", isTireRelated: true },
  { groupKey: "lights", groupLabel: "Свет", code: "truck_lights", label: "Световые приборы", appliesTo: "truck", category: "electrical" },
  { groupKey: "lights", groupLabel: "Свет", code: "truck_mirrors", label: "Зеркала и стёкла", appliesTo: "truck", category: "body" },
  { groupKey: "fluids", groupLabel: "Жидкости", code: "truck_fluids", label: "Технические жидкости", appliesTo: "truck", category: "engine" },
  { groupKey: "cabin", groupLabel: "Кабина", code: "truck_cabin", label: "Кабина", appliesTo: "truck", category: "body" },
  { groupKey: "documents", groupLabel: "Документы", code: "truck_docs", label: "Документы", appliesTo: "truck", category: "documents" },
];

export const DEFAULT_TRAILER_ITEMS: TemplateItemSeed[] = [
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_tires", label: "Шины прицепа", appliesTo: "trailer", category: "tires", isTireRelated: true },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_wheels", label: "Колёса прицепа", appliesTo: "trailer", category: "tires" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_brakes", label: "Тормоза прицепа", appliesTo: "trailer", category: "brakes" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_lights", label: "Свет прицепа", appliesTo: "trailer", category: "electrical" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_pneumatic", label: "Пневмосистема", appliesTo: "trailer", category: "brakes" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_frame", label: "Рама", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_coupling", label: "Сцепное устройство прицепа", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_landing", label: "Опорные устройства", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_doors", label: "Двери / борта", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_fasteners", label: "Крепления", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_platform", label: "Состояние площадки", appliesTo: "trailer", category: "trailer" },
  { groupKey: "trailer", groupLabel: "Прицеп", code: "trailer_damage", label: "Повреждения прицепа", appliesTo: "trailer", category: "body" },
];

export const CONTAINER_TRAILER_ITEMS: TemplateItemSeed[] = [
  {
    groupKey: "trailer",
    groupLabel: "Прицеп",
    code: "trailer_container_locks",
    label: "Крепление контейнера",
    appliesTo: "trailer",
    category: "trailer",
  },
];

export const SYSTEM_TEMPLATES: Array<{
  name: string;
  type: string;
  vehicleKind: "truck" | "trailer" | "any";
  items: TemplateItemSeed[];
}> = [
  { name: "Предрейсовый осмотр тягача и прицепа", type: "pre_trip", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Послерейсовый осмотр", type: "post_trip", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Ежедневный осмотр", type: "daily", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Внеплановый осмотр", type: "unscheduled", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Приём ТС", type: "receive", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Передача ТС другому водителю", type: "handover", vehicleKind: "any", items: [...DEFAULT_TRUCK_ITEMS, ...DEFAULT_TRAILER_ITEMS] },
  { name: "Осмотр полуприцепа", type: "unscheduled", vehicleKind: "trailer", items: DEFAULT_TRAILER_ITEMS },
  { name: "Контейнеровоз", type: "pre_trip", vehicleKind: "trailer", items: [...DEFAULT_TRAILER_ITEMS, ...CONTAINER_TRAILER_ITEMS] },
];

export function itemsForVehicle(opts: {
  items: TemplateItemSeed[];
  hasTrailer: boolean;
  isContainer?: boolean;
}): TemplateItemSeed[] {
  return opts.items.filter((item) => {
    if (item.appliesTo === "trailer" && !opts.hasTrailer) return false;
    if (item.code === "trailer_container_locks" && !opts.isContainer) return false;
    return true;
  });
}
