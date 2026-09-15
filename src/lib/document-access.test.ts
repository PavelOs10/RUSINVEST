import assert from "node:assert/strict";
import test from "node:test";
import type { SessionUser } from "./auth";
import { canViewTripDocuments, type TripDocContext } from "./document-access";

function session(role: SessionUser["role"], companyId: string): SessionUser {
  return {
    id: `${role}-user`,
    email: `${role}@example.test`,
    fullName: role,
    phone: "+70000000000",
    role,
    companyId,
    companyName: companyId,
  };
}

const platformTrip: TripDocContext = {
  tripId: "trip-1",
  carrierCompanyId: "carrier-a",
  assignedDriverId: null,
  orderSource: "platform",
  linkedPlatformOrderId: null,
  orderId: "order-1",
  shipperCompanyId: "shipper-a",
};

test("trip documents are scoped to participating companies", async () => {
  assert.equal(await canViewTripDocuments(session("carrier_owner", "carrier-a"), platformTrip), true);
  assert.equal(await canViewTripDocuments(session("carrier_owner", "carrier-b"), platformTrip), false);
  assert.equal(await canViewTripDocuments(session("shipper", "shipper-a"), platformTrip), true);
  assert.equal(await canViewTripDocuments(session("shipper", "shipper-b"), platformTrip), false);
});

test("platform staff cannot read an unshared internal carrier archive", async () => {
  const internalTrip: TripDocContext = {
    ...platformTrip,
    orderSource: "carrier_own",
    linkedPlatformOrderId: null,
  };
  assert.equal(await canViewTripDocuments(session("dispatcher", "rusinvest"), platformTrip), true);
  assert.equal(await canViewTripDocuments(session("dispatcher", "rusinvest"), internalTrip), false);
});
