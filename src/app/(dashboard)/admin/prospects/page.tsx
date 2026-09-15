import { requireSession } from "@/lib/auth";
import { AdminProspectsPage } from "@/components/features/admin-prospects-page";

export default async function AdminProspectsRoute() {
  await requireSession(["admin"]);
  return <AdminProspectsPage />;
}
