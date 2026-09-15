export type PublicOrder = {
  publicId: string;
  origin: string;
  destination: string;
  loadingDateFrom: string;
  loadingDateTo: string;
  containerType: string;
  containerSize: string | null;
  cargoWeightKg: number | null;
  carrierPayout: number | null;
  currency: "RUB";
  vatMode: string | null;
  distanceKm: number | null;
  publishedAt: string;
  updatedAt: string;
  status: "open";
};

export type PublicOrdersResponse = {
  items: PublicOrder[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  generatedAt: string;
  source: "production";
};

export type CitySuggestion = {
  value: string;
  unrestricted_value?: string;
  data?: {
    city?: string;
    region?: string;
    geo_lat?: string;
    geo_lon?: string;
  };
};

export type CalculateRequest = {
  from: string;
  to: string;
  containerType: string;
  weightTons: number;
  transportDate: string;
  name: string;
  phone: string;
  email?: string;
  consent: true;
  sessionId: string;
  source: string;
  formSource: string;
  consentAcceptedAt: string;
  policyVersion: string;
  consentType: string;
  idempotencyKey: string;
  utm?: Record<string, string>;
  pageUrl?: string;
};

export type CalculateResponse = {
  calculationId: string;
  status: "manual_review";
  message: string;
  distanceKm?: number;
  priceFrom?: number;
  priceTo?: number;
  currency: "RUB";
  etaHours?: number;
  source: "production";
  correlationId?: string;
};

export type CalculateErrorPayload = {
  error: string;
  correlationId?: string;
  code?: string;
  fields?: Record<string, string>;
  retryAfterSeconds?: number;
};

export type RoutePageContent = {
  slug: string;
  fromCity: string;
  toCity: string;
  title: string;
  description: string;
  h1: string;
  intro: string;
  distanceKm: number;
  avgPriceFrom: number;
  avgPriceTo: number;
  transitDays: string;
  faq: Array<{ question: string; answer: string }>;
  orders: Array<{
    id: string;
    fromCity: string;
    toCity: string;
    bodyType: string;
    weightTons: number;
    priceFrom: number;
    distanceKm?: number;
    publishedAt: string;
  }>;
};
