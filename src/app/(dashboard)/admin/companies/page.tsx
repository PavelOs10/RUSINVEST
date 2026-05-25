import prisma from "@/lib/prisma";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { Card, Badge } from "@/components/ui";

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
      <Card>
        <div className="overflow-x-auto -m-6 p-6">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-muted-foreground text-left">
                <th className="pb-3 pr-4">Название</th>
                <th className="pb-3 pr-4">Тип</th>
                <th className="pb-3 pr-4">ИНН</th>
                <th className="pb-3 pr-4">Город</th>
                <th className="pb-3 pr-4">Пользователи</th>
                <th className="pb-3">Статус</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => (
                <tr key={c.id} className="border-b border-border/50">
                  <td className="py-3 pr-4 font-medium">{c.companyName}</td>
                  <td className="py-3 pr-4">{c.companyType}</td>
                  <td className="py-3 pr-4">{c.inn || "—"}</td>
                  <td className="py-3 pr-4">{c.city || "—"}</td>
                  <td className="py-3 pr-4">{c._count.users}</td>
                  <td className="py-3"><Badge status={c.status} label={c.status === "active" ? "Активна" : "Архив"} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </div>
  );
}
