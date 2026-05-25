import { AnalyticsDashboard } from "@/components/features/analytics-dashboard";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function AdminAnalyticsPage() {
  await requireSession(["admin"]);
  if (!(await requireSession(["admin"]))) redirect("/login");
  return <AnalyticsDashboard title="Аналитика платформы" />;
}
