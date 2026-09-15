import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { PortPassesPage } from "@/components/features/port-passes-page";
import { LoadingSpinner } from "@/components/ui";

export default async function AdminPortPassesPage() {
  await requireSession(["admin"]);
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <PortPassesPage admin />
    </Suspense>
  );
}
