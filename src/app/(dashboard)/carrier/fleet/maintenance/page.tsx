import { Suspense } from "react";
import { FleetProblemsPage } from "@/components/features/fleet-problems-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <FleetProblemsPage />
    </Suspense>
  );
}
