import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { BusinessFinancingPage } from "@/components/features/business-financing-page";

export default async function Page() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "carrier_owner") redirect("/login");
  const company = await prisma.company.findUnique({
    where: { id: session.companyId },
    select: { companyName: true, inn: true },
  });
  return (
    <BusinessFinancingPage
      companyName={company?.companyName ?? session.companyName}
      inn={company?.inn ?? null}
      fullName={session.fullName}
      role={session.role}
      phone={session.phone}
      email={session.email}
    />
  );
}
