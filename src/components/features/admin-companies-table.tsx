"use client";

import { Badge } from "@/components/ui";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { ResizableTh } from "@/components/ui/resizable-th";

const TABLE_ID = "admin-companies";

export type AdminCompanyRow = {
  id: string;
  companyName: string;
  companyType: string;
  inn?: string | null;
  city?: string | null;
  status: string;
  _count: { users: number };
};

export function AdminCompaniesTable({ companies }: { companies: AdminCompanyRow[] }) {
  const cols = useResizableColumns(TABLE_ID, {
    name: 24,
    type: 14,
    inn: 12,
    city: 14,
    users: 10,
    status: 12,
  });
  const { fontSizePx } = useTableFontSize(TABLE_ID, 12);
  const w = cols.widths;
  const th = "pb-3 pr-4 text-muted-foreground";

  return (
    <div className="overflow-x-auto">
      <table
        data-table-id={TABLE_ID}
        className="w-full table-fixed min-w-[700px]"
        style={{ fontSize: `${fontSizePx}px` }}
      >
        <colgroup>
          {Object.entries(w).map(([k, pct]) => (
            <col key={k} style={{ width: `${pct}%` }} />
          ))}
        </colgroup>
        <thead>
          <tr className="border-b border-border text-left">
            <ResizableTh colKey="name" width={w.name} onResizeStart={cols.startResize} className={th}>Название</ResizableTh>
            <ResizableTh colKey="type" width={w.type} onResizeStart={cols.startResize} className={th}>Тип</ResizableTh>
            <ResizableTh colKey="inn" width={w.inn} onResizeStart={cols.startResize} className={th}>ИНН</ResizableTh>
            <ResizableTh colKey="city" width={w.city} onResizeStart={cols.startResize} className={th}>Город</ResizableTh>
            <ResizableTh colKey="users" width={w.users} onResizeStart={cols.startResize} className={th}>Пользователи</ResizableTh>
            <ResizableTh colKey="status" width={w.status} onResizeStart={cols.startResize} className={th}>Статус</ResizableTh>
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
              <td className="py-3">
                <Badge status={c.status} label={c.status === "active" ? "Активна" : "Архив"} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
