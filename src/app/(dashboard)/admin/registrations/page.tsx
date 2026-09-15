import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { serializeForClient } from "@/lib/serialize";
import { RegistrationsReviewPanel, type RegistrationCompany } from "@/components/features/registrations-review-panel";

export default async function AdminRegistrationsPage() {
  const session = await requireSession(["admin"]);
  if (!session) redirect("/login");

  const joinRequests = await prisma.companyJoinRequest.findMany({
    select: { companyId: true },
  });
  const companies = await prisma.company.findMany({
    where: {
      OR: [
        { selfRegistered: true },
        { users: { some: { status: "pending_approval" } } },
        { id: { in: [...new Set(joinRequests.map((request) => request.companyId))] } },
      ],
    },
    include: {
      users: {
        select: {
          id: true,
          fullName: true,
          email: true,
          phone: true,
          role: true,
          status: true,
          emailVerified: true,
          emailVerifiedAt: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      },
      approvedBy: { select: { fullName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return (
    <RegistrationsReviewPanel
      companies={serializeForClient(companies) as unknown as RegistrationCompany[]}
    />
  );
}
