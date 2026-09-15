import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { UserManagement } from "@/components/features/user-management";
import { canManageShipperAccess } from "@/lib/shipper-access";

export default async function ShipperEmployeesPage() {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");
  if (!canManageShipperAccess(session)) redirect("/shipper");

  return (
    <UserManagement
      actorRole="shipper"
      title="Сотрудники"
      subtitle="Учётные записи сотрудников вашей компании с собственным логином"
    />
  );
}
