import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { DispatcherOpsTeamPage } from "@/components/features/dispatcher-ops-team-page";

export default async function DispatcherUsersPage() {
  const session = await requireSession(["dispatcher", "admin"]);
  if (!session) redirect("/login");
  return <DispatcherOpsTeamPage />;
}
