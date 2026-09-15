import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { DriverSummaryDashboard } from "@/components/features/driver-summary-dashboard";
import { LoadingSpinner } from "@/components/ui";

export default async function CarrierAnalyticsPage() {
  await requireSession(["carrier_owner"]);
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <DriverSummaryDashboard title="Сводка по водителям" />
    </Suspense>
  );
}
