import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { AdminSupportPage } from "@/components/features/admin-support-page";

export default async function AdminSupportRoute() {
  await requireSession(["admin"]);
  return (
    <Suspense fallback={null}>
      <AdminSupportPage />
    </Suspense>
  );
}
