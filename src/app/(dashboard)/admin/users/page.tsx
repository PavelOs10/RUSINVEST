import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { UserManagement } from "@/components/features/user-management";

export default async function AdminUsersPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");

  return (
    <UserManagement
      actorRole="admin"
      title="Пользователи"
      subtitle="Создание и управление учётными записями. Сессии, 2FA и блокировка — безопасностные права администратора."
    />
  );
}
