import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TrashPage } from "@/components/features/trash-page";

export default async function ShipperTrashPage() {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");
  return <TrashPage />;
}
