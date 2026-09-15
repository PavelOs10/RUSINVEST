import { requireSession } from "@/lib/auth";
import { AdminShipperTermsDetail } from "@/components/features/admin-shipper-terms-detail";

export const dynamic = "force-dynamic";

export default async function AdminShipperTermsDetailPage({
  params,
}: {
  params: Promise<{ companyId: string }>;
}) {
  const session = await requireSession(["admin", "dispatcher"]);
  const { companyId } = await params;
  return <AdminShipperTermsDetail companyId={companyId} role={session.role} />;
}
