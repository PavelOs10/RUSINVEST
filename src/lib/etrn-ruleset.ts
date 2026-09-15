import {
  EMPTY_PARTY,
  RUSINVEST_EXPEDITOR,
  type ExpeditorMode,
  type TransportParticipants,
  type TransportParty,
} from "@/lib/transport-participants";

export const ETRN_MAPPING_VERSION = "2026-09";

export type PersonType = "legal" | "ip" | "person";

export type EtrnParty = TransportParty & {
  personType?: PersonType;
  ogrn?: string;
  email?: string;
};

export type ForwarderBlock = {
  mode: ExpeditorMode;
  party: EtrnParty;
  client: EtrnParty;
  contractNumber: string;
  contractDate: string;
  takesPossession: boolean;
  warehouseStorage: boolean;
};

export type EtrnParticipants = TransportParticipants & {
  mappingVersion: string;
  forwarderTakesPossession: boolean;
  warehouseStorage: boolean;
  forwarderClient: TransportParty;
  forwarderContractNumber: string;
  forwarderContractDate: string;
  transportOrganizationCustomer?: TransportParty;
};

export function emptyEtrnParticipants(): EtrnParticipants {
  return {
    consignorSameAsCustomer: true,
    consigneeSameAsCustomer: false,
    consignor: { ...EMPTY_PARTY },
    consignee: { ...EMPTY_PARTY },
    expeditorMode: "rusinvest",
    expeditor: { ...RUSINVEST_EXPEDITOR },
    mappingVersion: ETRN_MAPPING_VERSION,
    forwarderTakesPossession: false,
    warehouseStorage: false,
    forwarderClient: { ...EMPTY_PARTY },
    forwarderContractNumber: "",
    forwarderContractDate: "",
  };
}

export function parseEtrnParticipants(raw: unknown): EtrnParticipants {
  const base = emptyEtrnParticipants();
  if (!raw || typeof raw !== "object") return base;
  const v = raw as Partial<EtrnParticipants> & { expeditorMode?: ExpeditorMode };
  return {
    ...base,
    consignorSameAsCustomer: v.consignorSameAsCustomer !== false,
    consigneeSameAsCustomer: Boolean(v.consigneeSameAsCustomer),
    consignor: { ...EMPTY_PARTY, ...(v.consignor || {}) },
    consignee: { ...EMPTY_PARTY, ...(v.consignee || {}) },
    expeditorMode: v.expeditorMode === "none" || v.expeditorMode === "other" ? v.expeditorMode : "rusinvest",
    expeditor: { ...RUSINVEST_EXPEDITOR, ...(v.expeditor || {}) },
    mappingVersion: v.mappingVersion || ETRN_MAPPING_VERSION,
    forwarderTakesPossession: Boolean(v.forwarderTakesPossession),
    warehouseStorage: Boolean(v.warehouseStorage),
    forwarderClient: { ...EMPTY_PARTY, ...(v.forwarderClient || {}) },
    forwarderContractNumber: v.forwarderContractNumber || "",
    forwarderContractDate: v.forwarderContractDate || "",
    transportOrganizationCustomer: v.transportOrganizationCustomer
      ? { ...EMPTY_PARTY, ...v.transportOrganizationCustomer }
      : undefined,
  };
}

export type EtrnScenario = "A_no_forwarder" | "B_forwarder_possession" | "C_forwarder_no_possession";

export function etrnScenario(p: EtrnParticipants): EtrnScenario {
  if (p.expeditorMode === "none") return "A_no_forwarder";
  return p.forwarderTakesPossession ? "B_forwarder_possession" : "C_forwarder_no_possession";
}

export type EtrnCheck = { ok: boolean; label: string; hint?: string };

export function etrnLegalConsignor(input: {
  participants: EtrnParticipants;
  customerName?: string | null;
}): TransportParty {
  const p = input.participants;
  if (etrnScenario(p) === "B_forwarder_possession") {
    return p.expeditorMode === "rusinvest" ? RUSINVEST_EXPEDITOR : p.expeditor;
  }
  if (p.consignorSameAsCustomer) {
    return { ...EMPTY_PARTY, name: input.customerName || p.consignor.name, inn: p.consignor.inn };
  }
  return p.consignor;
}

/**
 * Готовность ЭТрН по ruleset 2026-09: обязательные реквизиты, а не число карточек.
 * Юридические роли не равны внутренним ролям платформы.
 */
export function etrnRulesetReadiness(input: {
  participants: EtrnParticipants;
  customerName?: string | null;
  carrierName?: string | null;
  carrierInn?: string | null;
  driverName?: string | null;
  driverInn?: string | null;
  driverLicense?: string | null;
  truckLabel?: string | null;
  truckVin?: string | null;
  trailerLabel?: string | null;
  trailerVin?: string | null;
  cargoName?: string | null;
  hasPickup?: boolean;
  hasDropoff?: boolean;
}): { ready: boolean; missing: string[]; items: EtrnCheck[]; scenario: EtrnScenario } {
  const p = input.participants;
  const scenario = etrnScenario(p);
  const consignor = etrnLegalConsignor({ participants: p, customerName: input.customerName });
  const consignee = p.consigneeSameAsCustomer
    ? { name: input.customerName || p.consignee.name }
    : p.consignee;
  const driverIdOk = Boolean(input.driverInn || input.driverLicense);
  const items: EtrnCheck[] = [
    { ok: Boolean(consignor.name), label: "Грузоотправитель", hint: "Не указан грузоотправитель." },
    { ok: Boolean(consignee.name), label: "Грузополучатель", hint: "Не указан грузополучатель." },
    { ok: Boolean(input.carrierName), label: "Перевозчик", hint: "Не указан перевозчик." },
    { ok: Boolean(input.driverName), label: "Водитель", hint: "Не указан водитель." },
    {
      ok: driverIdOk,
      label: "Идентификация водителя",
      hint: "Не указан ИНН водителя или данные водительского удостоверения.",
    },
    { ok: Boolean(input.truckLabel), label: "Тягач", hint: "Не указан тягач." },
    { ok: Boolean(input.trailerLabel), label: "Прицеп / полуприцеп", hint: "Не указан прицеп или полуприцеп." },
    { ok: Boolean(input.hasPickup), label: "Место погрузки", hint: "Не указано место погрузки." },
    { ok: Boolean(input.hasDropoff), label: "Место выгрузки", hint: "Не указано место выгрузки." },
    { ok: Boolean(input.cargoName), label: "Груз", hint: "Не указано наименование груза." },
  ];
  if (scenario !== "A_no_forwarder") {
    items.push({
      ok: Boolean(p.forwarderClient.name || input.customerName),
      label: "Клиент экспедитора",
      hint: "Не указан клиент экспедитора.",
    });
    items.push({
      ok: Boolean(p.forwarderContractNumber && p.forwarderContractDate),
      label: "Договор экспедиции",
      hint: "Не указаны номер и дата договора транспортной экспедиции.",
    });
  }
  const missing = items.filter((i) => !i.ok).map((i) => i.hint || `Не указан ${i.label.toLowerCase()}.`);
  return { ready: missing.length === 0, missing, items, scenario };
}

export function forwarderDocumentsAllowed(p: EtrnParticipants) {
  const scenario = etrnScenario(p);
  return {
    orderToForwarder: scenario !== "A_no_forwarder",
    forwarderReceipt: scenario === "B_forwarder_possession",
    warehouseReceipt: scenario === "B_forwarder_possession" && p.warehouseStorage,
  };
}
