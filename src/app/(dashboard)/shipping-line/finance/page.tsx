import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { FinancePage } from "@/components/features/finance-page";
import { EmptyEquipmentSection } from "@/components/features/empty-equipment-section";

export default async function ShippingLineFinancePage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  return (
    <div className="space-y-6">
      <FinancePage />
      <EmptyEquipmentSection />
    </div>
  );
}
