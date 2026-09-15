import { requireSession } from "@/lib/auth";
import { SettingsApiPage } from "@/components/features/settings-api-page";

export default async function Page() {
  await requireSession(["carrier_owner"]);
  return <SettingsApiPage />;
}
