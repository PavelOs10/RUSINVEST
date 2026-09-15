import { requireSession } from "@/lib/auth";
import { DispatcherReconciliationPage } from "@/components/features/dispatcher-reconciliation-page";

export default async function AdminReconciliationRoute() {
  await requireSession(["admin"]);
  return <DispatcherReconciliationPage />;
}
