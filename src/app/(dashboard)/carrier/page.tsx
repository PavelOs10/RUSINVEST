import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CarrierMarketplacePage } from "@/components/features/carrier-marketplace-page";

export default async function CarrierPage() {
  const session = await requireSession(["carrier_owner"]);
  if (!session) redirect("/login");

  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { vatMode: true },
  });

  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <CarrierMarketplacePage viewerVatMode={company?.vatMode} />
    </Suspense>
  );
}
