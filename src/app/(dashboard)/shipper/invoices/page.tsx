import { Suspense } from "react";
import { FinancePage } from "@/components/features/finance-page";
import { requireSession } from "@/lib/auth";

export default async function ShipperInvoicesPage() {
  await requireSession(["shipper"]);
  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <FinancePage title="Счета и УПД" />
    </Suspense>
  );
}
