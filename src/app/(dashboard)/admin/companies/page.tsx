import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { TableCard } from "@/components/ui/table-card";
import { AdminCompaniesTable } from "@/components/features/admin-companies-table";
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
      <h1 className="text-2xl font-bold">Компании</h1>
      <TableCard tableId="admin-companies" title="Список компаний" defaultFontSize={12}>
        <AdminCompaniesTable companies={serializeForClient(companies)} />
      </TableCard>
    </div>
  );
}
