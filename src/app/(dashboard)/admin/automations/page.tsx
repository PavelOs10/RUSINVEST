import { requireSession } from "@/lib/auth";
import { AdminAutomationsPage } from "@/components/features/admin-automations-page";

export default async function AdminAutomationsRoute() {
  await requireSession(["admin"]);
  return <AdminAutomationsPage />;
}
