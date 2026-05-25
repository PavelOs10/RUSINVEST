import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { ShipperOrdersPage } from "@/components/features/shipper-orders-page";

export default async function ShippingLinePage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <ShipperOrdersPage companyName={session.companyName} basePath="/shipping-line" title="Мои перевозки" />
    </Suspense>
  );
}
