import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { CarrierGoalsPage } from "@/components/features/carrier-goals-page";

export default async function CarrierGoalsRoute() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");
  return <CarrierGoalsPage />;
}
