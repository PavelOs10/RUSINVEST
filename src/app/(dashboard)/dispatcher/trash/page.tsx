import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TrashPage } from "@/components/features/trash-page";

export default async function DispatcherTrashPage() {
  const session = await requireSession(["dispatcher"]);
  if (!session) redirect("/login");
  return <TrashPage roleLabel="Диспетчерская" />;
}
