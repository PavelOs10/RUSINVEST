import assert from "node:assert/strict";
import test from "node:test";
import { PUBLIC_ID_RE, serializePublicOrder } from "./public-orders";

const base = {
  id: "internal-id",
  publicId: "54ec5bc7-bb5e-49ed-8af1-dac187cb1d45",
  pickupCity: "Москва",
  dropoffCity: "Казань",
  readyDate: new Date("2026-10-01T08:00:00Z"),
  pickupTimeWindowFrom: null,
  pickupTimeWindowTo: null,
  containerType: "ft20",
  containerTypeDetailed: "20DC",
  cargoWeight: 20000,
  carrierPayout: 85000,
  publicPayoutVisible: false,
  publicWeightVisible: false,
  publicPublishedAt: new Date("2026-09-15T00:00:00Z"),
  vatMode: "vat_22",
  distanceKm: 810,
  createdAt: new Date("2026-09-15T00:00:00Z"),
  updatedAt: new Date("2026-09-15T01:00:00Z"),
} as unknown as Parameters<typeof serializePublicOrder>[0];

test("public order serialization masks protected commercial fields", () => {
  const order = serializePublicOrder(base);
  assert.equal(order.cargoWeightKg, null);
  assert.equal(order.carrierPayout, null);
  assert.equal(PUBLIC_ID_RE.test(order.publicId), true);
});

test("public order serialization reveals only explicitly enabled fields", () => {
  const order = serializePublicOrder({
    ...base,
    publicWeightVisible: true,
    publicPayoutVisible: true,
  });
  assert.equal(order.cargoWeightKg, 20000);
  assert.equal(order.carrierPayout, 85000);
});
