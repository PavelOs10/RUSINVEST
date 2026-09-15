import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { ShipperCreditPage } from "@/components/features/shipper-credit-page";

export const dynamic = "force-dynamic";

export default async function ShipperRusinvestFinancePage() {
  await requireSession(["shipper"]);
  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <ShipperCreditPage />
    </Suspense>
  );
}
