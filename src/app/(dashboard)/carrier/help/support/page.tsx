import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { CarrierSupportPage } from "@/components/features/carrier-support-page";

export default async function CarrierHelpSupportPage() {
  const session = await requireSession(["carrier_owner"]);
  return (
    <Suspense fallback={null}>
      <CarrierSupportPage defaultName={session.fullName} defaultPhone={session.phone} />
    </Suspense>
  );
}
