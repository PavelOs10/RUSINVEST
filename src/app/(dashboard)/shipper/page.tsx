import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ShipperOrdersPage } from "@/components/features/shipper-orders-page";
import { canCreateShipperOrders } from "@/lib/shipper-access";

export default async function ShipperPage() {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");

  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <ShipperOrdersPage companyName={session.companyName} canCreateOrders={canCreateShipperOrders(session)} />
    </Suspense>
  );
}
