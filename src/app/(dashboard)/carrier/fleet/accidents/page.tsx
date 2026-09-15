import { Suspense } from "react";
import { AccidentsPage } from "@/components/features/accidents-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <AccidentsPage />
    </Suspense>
  );
}
