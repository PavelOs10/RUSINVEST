import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { SettingsApiPage } from "@/components/features/settings-api-page";
import { canManageShipperAccess } from "@/lib/shipper-access";

export default async function Page() {
  const session = await requireSession(["shipper"]);
  if (!canManageShipperAccess(session)) redirect("/shipper");
  return <SettingsApiPage />;
}
