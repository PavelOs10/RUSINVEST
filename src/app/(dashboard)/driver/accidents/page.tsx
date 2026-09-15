import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { AccidentsPage } from "@/components/features/accidents-page";
import { LoadingSpinner } from "@/components/ui";

export default async function DriverAccidentsPage() {
  await requireSession(["driver_light"]);
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <AccidentsPage />
    </Suspense>
  );
}
