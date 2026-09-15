import { requireSession } from "@/lib/auth";
import { ShipperGoalsPage } from "@/components/features/shipper-goals-page";

export const dynamic = "force-dynamic";

export default async function Page() {
  await requireSession(["shipper"]);
  return <ShipperGoalsPage />;
}
