import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { EmptyEquipmentSection } from "@/components/features/empty-equipment-section";

export default async function ShippingLineEmptyEquipmentPage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Сдача порожнего оборудования</h1>
        <p className="text-muted-foreground mt-1">
          Инструкции по сдаче порожних контейнеров для линии {session.companyName}
        </p>
      </div>
      <EmptyEquipmentSection />
    </div>
  );
}
