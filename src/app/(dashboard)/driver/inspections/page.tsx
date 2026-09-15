import { Suspense } from "react";
import { DriverInspectionsPage } from "@/components/features/driver-inspections-page";
import { LoadingSpinner } from "@/components/ui";

export default function DriverInspectionsRoute() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <DriverInspectionsPage />
    </Suspense>
  );
}
