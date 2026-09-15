import { requireSession } from "@/lib/auth";
import { SettingsIntegrationsPage } from "@/components/features/settings-integrations-page";

export default async function Page() {
  await requireSession(["carrier_owner"]);
  return <SettingsIntegrationsPage />;
}
