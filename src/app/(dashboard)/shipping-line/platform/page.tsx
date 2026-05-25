import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { PlatformTripsPage } from "@/components/features/platform-trips-page";

export default async function ShippingLinePlatformPage() {
  const session = await requireSession(["shipping_line"]);
  if (!session) redirect("/login");

  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { vatMode: true },
  });

  return (
    <Suspense fallback={<p className="text-muted-foreground">Загрузка...</p>}>
      <PlatformTripsPage viewerVatMode={company?.vatMode} basePath="/shipping-line" />
    </Suspense>
  );
}
