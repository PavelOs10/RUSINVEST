import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { DispatcherAnalyticsPage } from "@/components/features/dispatcher-analytics-page";

export default async function DispatcherAnalyticsRoute() {
  const session = await requireSession(["dispatcher", "admin"]);
  if (!session) redirect("/login");
  return <DispatcherAnalyticsPage />;
}
