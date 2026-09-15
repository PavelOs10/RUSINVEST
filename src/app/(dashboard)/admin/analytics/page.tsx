import { AnalyticsDashboard } from "@/components/features/analytics-dashboard";
import { AdminPlatformKpis } from "@/components/features/admin-platform-kpis";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";

export default async function AdminAnalyticsPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");
  return (
    <div className="space-y-6">
      <AdminPlatformKpis />
      <AnalyticsDashboard title="Аналитика платформы" />
    </div>
  );
}
