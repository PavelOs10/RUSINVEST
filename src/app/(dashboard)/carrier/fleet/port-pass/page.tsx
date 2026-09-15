import { Suspense } from "react";
import { PortPassesPage } from "@/components/features/port-passes-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <PortPassesPage />
    </Suspense>
  );
}
