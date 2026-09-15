import { requireSession } from "@/lib/auth";
import { AdminAuditPage } from "@/components/features/admin-audit-page";

export default async function AdminAuditRoute() {
  await requireSession(["admin"]);
  return <AdminAuditPage />;
}
