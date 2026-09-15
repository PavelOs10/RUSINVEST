import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { UserManagement } from "@/components/features/user-management";

export default async function CarrierEmployeesPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  return (
    <UserManagement
      actorRole="carrier_owner"
      title="Сотрудники"
      subtitle="Учётные записи сотрудников вашей компании с собственным логином"
    />
  );
}
