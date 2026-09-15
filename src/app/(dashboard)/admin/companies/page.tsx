import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TableCard } from "@/components/ui/table-card";
import { AdminCompaniesTable } from "@/components/features/admin-companies-table";
import { AdminCompanyForm } from "@/components/features/admin-company-form";
import { serializeForClient } from "@/lib/serialize";

export default async function AdminCompaniesPage() {
  await requireSession(["admin"]);
  if (!(await requireSession(["admin"]))) redirect("/login");

  const companies = await prisma.company.findMany({
    include: { _count: { select: { users: true, vehicles: true, drivers: true } } },
    orderBy: { createdAt: "desc" },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Компании</h1>
        <AdminCompanyForm />
      </div>
      <TableCard tableId="admin-companies" title="Список компаний" defaultFontSize={12}>
        <AdminCompaniesTable companies={serializeForClient(companies)} />
      </TableCard>
    </div>
  );
}
