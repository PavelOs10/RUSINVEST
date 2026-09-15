import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { FinancingLeasingAppsPage } from "@/components/features/financing-leasing-apps-page";
import { LoadingSpinner } from "@/components/ui";

export const dynamic = "force-dynamic";

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "carrier_owner") redirect("/login");
  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { companyName: true },
  });
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <FinancingLeasingAppsPage
        companyName={company?.companyName ?? session.companyName}
        fullName={session.fullName}
        phone={session.phone}
        email={session.email}
      />
    </Suspense>
  );
}
