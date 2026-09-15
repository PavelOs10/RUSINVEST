import { Suspense } from "react";
import { FuelRefuelsPage } from "@/components/features/fuel-refuels-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <FuelRefuelsPage />
    </Suspense>
  );
}
