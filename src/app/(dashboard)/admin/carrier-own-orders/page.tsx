import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { AdminCarrierOwnOrdersPage } from "@/components/features/admin-carrier-own-orders-page";

export default async function AdminCarrierOwnOrdersRoute() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");
  return <AdminCarrierOwnOrdersPage />;
}
