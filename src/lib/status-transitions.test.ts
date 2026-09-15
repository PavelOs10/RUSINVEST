import assert from "node:assert/strict";
import test from "node:test";
import {
  canCancelOrder,
  isOrderTransitionAllowed,
  isTripTransitionAllowed,
  nextTripStatus,
} from "./status-transitions";

test("trip workflow only permits the next operational status", () => {
  assert.equal(nextTripStatus("assigned"), "accepted");
  assert.equal(isTripTransitionAllowed("assigned", "accepted"), true);
  assert.equal(isTripTransitionAllowed("assigned", "completed"), false);
  assert.equal(isTripTransitionAllowed("completed", "en_route"), false);
  assert.equal(nextTripStatus("cancelled"), null);
});

test("shipper can cancel only before carrier confirmation", () => {
  assert.equal(canCancelOrder({ role: "shipper", status: "new", hasConfirmedAssignment: false }), true);
  assert.equal(canCancelOrder({ role: "shipper", status: "new", hasConfirmedAssignment: true }), false);
  assert.equal(canCancelOrder({ role: "shipper", status: "published", hasConfirmedAssignment: false }), false);
});

test("staff cancellation does not reopen terminal orders", () => {
  assert.equal(canCancelOrder({ role: "dispatcher", status: "in_progress", hasConfirmedAssignment: true }), true);
  assert.equal(canCancelOrder({ role: "admin", status: "completed", hasConfirmedAssignment: true }), false);
  assert.equal(canCancelOrder({ role: "carrier_owner", status: "new", hasConfirmedAssignment: false }), false);
});

test("order workflow blocks skipped and reversed statuses", () => {
  assert.equal(isOrderTransitionAllowed("new", "verified"), true);
  assert.equal(isOrderTransitionAllowed("new", "published"), false);
  assert.equal(isOrderTransitionAllowed("published", "verified"), false);
  assert.equal(isOrderTransitionAllowed("completed", "closed"), true);
});
