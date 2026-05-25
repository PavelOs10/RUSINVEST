import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { UserManagement } from "@/components/features/user-management";

export default async function DispatcherUsersPage() {
  const session = await requireSession(["dispatcher"]);
  if (!session) redirect("/login");

  return (
    <UserManagement
      actorRole="dispatcher"
      title="Пользователи"
      subtitle="Регистрация заказчиков, перевозчиков и водителей"
    />
  );
}
