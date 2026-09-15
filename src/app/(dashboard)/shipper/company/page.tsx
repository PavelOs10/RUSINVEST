import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ShipperCompanyProfile } from "@/components/features/shipper-company-profile";

export default async function ShipperCompanyPage() {
  const session = await requireSession(["shipper"]);
  if (!session) redirect("/login");
  return <ShipperCompanyProfile />;
}
