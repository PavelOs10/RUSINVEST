import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { DispatcherProblemDetail } from "@/components/features/dispatcher-problem-detail";

export default async function CarrierProblemPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireSession(["carrier_owner", "admin"]);
  if (!session) redirect("/login");
  const { id } = await params;
  return <DispatcherProblemDetail id={id} variant="carrier" />;
}
