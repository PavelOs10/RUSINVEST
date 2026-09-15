import { requireSession } from "@/lib/auth";
import { DispatcherReconciliationPage } from "@/components/features/dispatcher-reconciliation-page";

export default async function DispatcherReconciliationRoute() {
  await requireSession(["dispatcher", "admin"]);
  return <DispatcherReconciliationPage />;
}
