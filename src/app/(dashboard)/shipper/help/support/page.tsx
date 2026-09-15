import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { CarrierSupportPage } from "@/components/features/carrier-support-page";

export default async function ShipperHelpSupportPage() {
  const session = await requireSession(["shipper"]);
  return (
    <Suspense fallback={null}>
      <CarrierSupportPage
        defaultName={session.fullName}
        defaultPhone={session.phone}
        basePath="/shipper/help/support"
      />
    </Suspense>
  );
}
