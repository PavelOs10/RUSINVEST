import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { FleetAnalyticsDashboard } from "@/components/features/fleet-analytics-dashboard";
import { LoadingSpinner } from "@/components/ui";

export default async function CarrierFleetAnalyticsPage() {
  await requireSession(["carrier_owner"]);
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <FleetAnalyticsDashboard />
    </Suspense>
  );
}
