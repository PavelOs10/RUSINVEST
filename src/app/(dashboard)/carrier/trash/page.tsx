import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TrashPage } from "@/components/features/trash-page";

export default async function CarrierTrashPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");
  return <TrashPage />;
}
