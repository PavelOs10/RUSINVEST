export type TransportParty = {
  name: string;
  inn: string;
  kpp: string;
  address: string;
  contact: string;
  phone: string;
};

export type ExpeditorMode = "rusinvest" | "none" | "other";

export type TransportParticipants = {
  consignorSameAsCustomer: boolean;
  consigneeSameAsCustomer: boolean;
  consignor: TransportParty;
  consignee: TransportParty;
  expeditorMode: ExpeditorMode;
  expeditor: TransportParty;
};

export const EMPTY_PARTY: TransportParty = {
  name: "",
  inn: "",
  kpp: "",
  address: "",
  contact: "",
  phone: "",
};

export const RUSINVEST_EXPEDITOR: TransportParty = {
  name: "ООО «РУСИНВЕСТ-ЛОГИСТИК»",
  inn: "2315210750",
  kpp: "231501001",
  address: "353912, Краснодарский край, г. Новороссийск",
  contact: "",
  phone: "",
};

export function emptyParticipants(): TransportParticipants {
  return {
    consignorSameAsCustomer: true,
    consigneeSameAsCustomer: false,
    consignor: { ...EMPTY_PARTY },
    consignee: { ...EMPTY_PARTY },
    expeditorMode: "rusinvest",
    expeditor: { ...RUSINVEST_EXPEDITOR },
  };
}

export function parseParticipants(raw: unknown): TransportParticipants {
  const base = emptyParticipants();
  if (!raw || typeof raw !== "object") return base;
  const v = raw as Partial<TransportParticipants>;
  return {
    consignorSameAsCustomer: v.consignorSameAsCustomer !== false,
    consigneeSameAsCustomer: Boolean(v.consigneeSameAsCustomer),
    consignor: { ...EMPTY_PARTY, ...(v.consignor || {}) },
    consignee: { ...EMPTY_PARTY, ...(v.consignee || {}) },
    expeditorMode: v.expeditorMode === "none" || v.expeditorMode === "other" ? v.expeditorMode : "rusinvest",
    expeditor: { ...RUSINVEST_EXPEDITOR, ...(v.expeditor || {}) },
  };
}

export function partyFromCustomer(input: {
  name?: string | null;
  inn?: string | null;
  address?: string | null;
  contact?: string | null;
  phone?: string | null;
}): TransportParty {
  return {
    name: input.name || "",
    inn: input.inn || "",
    kpp: "",
    address: input.address || "",
    contact: input.contact || "",
    phone: input.phone || "",
  };
}

export type EtrnReadyItem = { ok: boolean; label: string };

export function etrnReadiness(input: {
  participants: TransportParticipants;
  customerName?: string | null;
  carrierName?: string | null;
  driverName?: string | null;
  truckLabel?: string | null;
  trailerLabel?: string | null;
  cargoName?: string | null;
  hasPickup?: boolean;
  hasDropoff?: boolean;
}): { done: number; total: number; items: EtrnReadyItem[]; missing: string[] } {
  const consignor = input.participants.consignorSameAsCustomer
    ? { name: input.customerName || "" }
    : input.participants.consignor;
  const consignee = input.participants.consigneeSameAsCustomer
    ? { name: input.customerName || "" }
    : input.participants.consignee;
  const items: EtrnReadyItem[] = [
    { ok: Boolean(consignor.name), label: "Грузоотправитель" },
    { ok: Boolean(consignee.name), label: "Грузополучатель" },
    { ok: Boolean(input.carrierName), label: "Перевозчик" },
    { ok: Boolean(input.driverName), label: "Водитель" },
    { ok: Boolean(input.truckLabel), label: "Тягач" },
    { ok: Boolean(input.trailerLabel), label: "Прицеп" },
    { ok: Boolean(input.hasPickup), label: "Погрузка" },
    { ok: Boolean(input.hasDropoff), label: "Выгрузка" },
  ];
  const done = items.filter((i) => i.ok).length;
  return {
    done,
    total: items.length,
    items,
    missing: items.filter((i) => !i.ok).map((i) => i.label),
  };
}
