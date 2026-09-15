import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TrashPage } from "@/components/features/trash-page";

export default async function AdminTrashPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");
  return <TrashPage roleLabel="Платформа" />;
}
