import assert from "node:assert/strict";
import test from "node:test";
import {
  BRAND_POSITIONING,
  buildAuthReturnTarget,
  normalizePublicAuthRole,
  sanitizeRegistrationContext,
  sanitizeReturnUrl,
} from "./public-auth";

const PUBLIC_ORDER_ID = "54ec5bc7-bb5e-49ed-8af1-dac187cb1d45";

test("positioning statement matches the approved wording", () => {
  assert.equal(
    BRAND_POSITIONING,
    "РУСИНВЕСТ — цифровой экспедитор, который объединяет заказчиков, перевозчиков и сервисы контейнерной логистики в одной системе."
  );
});

test("return url accepts allowlisted internal sections only", () => {
  assert.equal(sanitizeReturnUrl(`/public-orders/${PUBLIC_ORDER_ID}`), `/public-orders/${PUBLIC_ORDER_ID}`);
  assert.equal(sanitizeReturnUrl("/shipper/orders/new"), "/shipper/orders/new");
  assert.equal(sanitizeReturnUrl("/carrier"), "/carrier");
  assert.equal(sanitizeReturnUrl("/privacy"), null);
  assert.equal(sanitizeReturnUrl("/api/auth/login"), null);
  assert.equal(sanitizeReturnUrl("/carrier-external"), null);
});

test("return url rejects external and malformed destinations", () => {
  for (const value of [
    "https://evil.tld/carrier",
    "//evil.tld/carrier",
    "/\\evil.tld/carrier",
    "/%2F%2Fevil.tld",
    "/carrier/../../etc/passwd",
    "javascript:alert(1)",
    "/carrier\nSet-Cookie: x=1",
    "",
    "   ",
    null,
    undefined,
    42,
    `/carrier/${"a".repeat(600)}`,
  ]) {
    assert.equal(sanitizeReturnUrl(value), null, `ожидался отказ для ${JSON.stringify(value)}`);
  }
});

test("return url drops query and fragment so no parameters leak further", () => {
  assert.equal(sanitizeReturnUrl("/carrier/orders?email=user@company.ru"), "/carrier/orders");
  assert.equal(sanitizeReturnUrl("/shipper#token=abc"), "/shipper");
});

test("return target prefers an explicit safe return url", () => {
  const target = buildAuthReturnTarget({
    role: "carrier",
    orderId: PUBLIC_ORDER_ID,
    returnUrl: "/carrier/orders",
  });
  assert.equal(target?.href, "/carrier/orders");
  assert.equal(target?.kind, "section");
});

test("return target falls back to the public order path", () => {
  const target = buildAuthReturnTarget({ role: "carrier", orderId: PUBLIC_ORDER_ID, returnUrl: "https://evil.tld" });
  assert.equal(target?.href, `/public-orders/${PUBLIC_ORDER_ID}`);
  assert.equal(target?.kind, "order");
});

test("return target builds a calculation path only for shipper-side registrations", () => {
  const shipper = buildAuthReturnTarget({ role: "shipper", calculationId: "calc_123-AB" });
  assert.equal(shipper?.href, "/shipper/orders/new?calculationId=calc_123-AB");
  assert.equal(shipper?.kind, "calculation");
  assert.equal(buildAuthReturnTarget({ role: "carrier", calculationId: "calc_123-AB" }), null);
});

test("return target ignores unusable identifiers", () => {
  assert.equal(buildAuthReturnTarget({ role: "carrier", orderId: "not-a-uuid" }), null);
  assert.equal(buildAuthReturnTarget({ role: "shipper", calculationId: "../../etc" }), null);
  assert.equal(buildAuthReturnTarget({}), null);
});

test("role is accepted only as carrier or shipper", () => {
  assert.equal(normalizePublicAuthRole("carrier"), "carrier");
  assert.equal(normalizePublicAuthRole("shipper"), "shipper");
  for (const value of ["admin", "dispatcher", "CARRIER", "", null, undefined, 1]) {
    assert.equal(normalizePublicAuthRole(value), null);
  }
});

test("registration context keeps allowlisted keys and normalizes the return url", () => {
  const context = sanitizeRegistrationContext({
    source: "calculator",
    orderId: PUBLIC_ORDER_ID,
    calculationId: "calc_123",
    returnUrl: `/public-orders/${PUBLIC_ORDER_ID}?utm=1`,
    utm_source: "yandex",
    utm_medium: "cpc",
    role: "admin",
    userEmail: "user@company.ru",
  });

  assert.deepEqual(context, {
    source: "calculator",
    orderId: PUBLIC_ORDER_ID,
    calculationId: "calc_123",
    returnUrl: `/public-orders/${PUBLIC_ORDER_ID}`,
    utm_source: "yandex",
    utm_medium: "cpc",
  });
});

test("registration context drops values that look like personal data", () => {
  const context = sanitizeRegistrationContext({
    source: "hero_carrier",
    utm_campaign: "user@company.ru",
    utm_content: "+7 (999) 123-45-67",
    utm_term: "контейнерные перевозки",
  });

  assert.deepEqual(context, {
    source: "hero_carrier",
    utm_term: "контейнерные перевозки",
  });
});

test("registration context reads URLSearchParams and server searchParams alike", () => {
  const fromParams = sanitizeRegistrationContext(
    new URLSearchParams({ source: "hero_shipper", utm_source: "direct" })
  );
  assert.deepEqual(fromParams, { source: "hero_shipper", utm_source: "direct" });

  const fromServer = sanitizeRegistrationContext({ source: ["hero_shipper", "spoof"], utm_source: "direct" });
  assert.deepEqual(fromServer, { source: "hero_shipper", utm_source: "direct" });

  assert.deepEqual(sanitizeRegistrationContext(null), {});
  assert.deepEqual(sanitizeRegistrationContext("source=hero"), {});
});
