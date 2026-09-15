import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShipperIntegrationsPage } from "@/components/features/shipper-integrations-page";
import { canManageShipperAccess } from "@/lib/shipper-access";

export default async function Page() {
  const session = await requireSession(["shipper"]);
  if (!canManageShipperAccess(session)) redirect("/shipper");
  return <ShipperIntegrationsPage />;
}
