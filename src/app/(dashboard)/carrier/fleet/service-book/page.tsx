import { Suspense } from "react";
import { WorkOrdersPage } from "@/components/features/work-orders-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <WorkOrdersPage />
    </Suspense>
  );
}
