import { requireSession } from "@/lib/auth";
import { CarrierCompanyProfile } from "@/components/features/carrier-company-profile";

export default async function CarrierCompanyPage() {
  await requireSession(["carrier_owner"]);
  return <CarrierCompanyProfile />;
}
