import { Suspense } from "react";
import { PlannedMaintenancePage } from "@/components/features/planned-maintenance-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <PlannedMaintenancePage />
    </Suspense>
  );
}
