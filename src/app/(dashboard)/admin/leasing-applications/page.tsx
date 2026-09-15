import { Suspense } from "react";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { AdminLeasingApplicationsPage } from "@/components/features/admin-leasing-applications-page";
import { LoadingSpinner } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <AdminLeasingApplicationsPage />
    </Suspense>
  );
}
