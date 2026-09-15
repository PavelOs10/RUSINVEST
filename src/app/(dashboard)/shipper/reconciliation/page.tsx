import { requireSession } from "@/lib/auth";
import { ShipperReconciliationPage } from "@/components/features/shipper-reconciliation-page";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireSession(["shipper"]);
  return <ShipperReconciliationPage />;
}
