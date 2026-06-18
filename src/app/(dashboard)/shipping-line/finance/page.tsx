import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { FinancePage } from "@/components/features/finance-page";

export default async function ShippingLineFinancePage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <FinancePage />
    </Suspense>
  );
}
