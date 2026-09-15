import { requireSession } from "@/lib/auth";
import { AdminIntegrationsPage } from "@/components/features/admin-integrations-page";

export default async function AdminIntegrationsRoute() {
  await requireSession(["admin"]);
  return <AdminIntegrationsPage />;
}
