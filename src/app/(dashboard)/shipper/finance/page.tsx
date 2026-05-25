import { Suspense } from "react";
import { FinancePage } from "@/components/features/finance-page";

export default function ShipperFinancePage() {
  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <FinancePage />
    </Suspense>
  );
}
