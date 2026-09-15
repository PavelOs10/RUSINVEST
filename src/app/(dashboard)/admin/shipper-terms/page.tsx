import { requireSession } from "@/lib/auth";
import { AdminShipperTermsList } from "@/components/features/admin-shipper-terms-list";

export const dynamic = "force-dynamic";

export default async function AdminShipperTermsPage() {
  const session = await requireSession(["admin", "dispatcher"]);
  return <AdminShipperTermsList role={session.role} />;
}
