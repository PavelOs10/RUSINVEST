"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { Card, Badge, LoadingSpinner, Input, Button } from "@/components/ui";
import { TableCard } from "@/components/ui/table-card";
import { ResizableTh } from "@/components/ui/resizable-th";
import { useResizableColumns } from "@/hooks/use-resizable-columns";
import { useTableFontSize } from "@/hooks/use-table-font-size";
import { TooltipCell } from "@/components/ui/tooltip";
import { INVOICE_STATUS_LABELS } from "@/lib/constants";
import { formatCurrency, formatDate } from "@/lib/utils";
import { formatOrderRoute, formatDriverVehicleLine } from "@/lib/order-options";
import { ChevronDown, ChevronRight, Download } from "lucide-react";

type InvoiceRow = {
  id: string;
  invoiceNumber: string;
  updNumber?: string | null;
  amount: unknown;
  paidAmount: unknown;
  status: string;
  dueDate: string;
  edoDeadline?: string | null;
  paymentDueDate?: string | null;
  paidAt?: string | null;
  isConsolidated?: boolean;
  lineItems?: Array<{
    id: string;
    amount: number;
    order?: {
      id: string;
      orderNumber: string;
      pickupCity: string;
      dropoffCity: string;
      portCode?: string | null;
      customsRegime?: string | null;
      customsAddress?: string | null;
      orderDirection?: string | null;
      readyDate?: string;
    };
    driver?: { fullName: string } | null;
    vehicle?: {
      displayName?: string | null;
      truckNumber?: string;
      makeModel?: string | null;
      assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
    } | null;
  }>;
  trip?: {
    order: {
      id: string;
      orderNumber: string;
      pickupCity: string;
      dropoffCity: string;
      portCode?: string | null;
      customsRegime?: string | null;
      customsAddress?: string | null;
      orderDirection?: string | null;
      readyDate?: string;
    };
    assignedDriver?: { fullName: string } | null;
    assignedVehicle?: {
      displayName?: string | null;
      truckNumber?: string;
      makeModel?: string | null;
      assignedTrailer?: { truckNumber?: string; trailerNumber?: string | null } | null;
    } | null;
  };
};

function downloadRegistry(invoices: InvoiceRow[]) {
  const header = ["Погрузка", "№ заявки", "Водитель", "Маршрут", "Сумма", "Счёт/УПД", "Срок ЭДО", "Статус"];
  const rows = invoices.map((inv) => {
    const order = inv.trip?.order;
    const route = order ? formatOrderRoute(order) : "";
    return [
      order?.readyDate ? formatDate(order.readyDate) : "",
      order?.orderNumber || "",
      inv.trip?.assignedDriver?.fullName || "",
      route,
      String(Number(inv.amount)),
      `${inv.invoiceNumber}${inv.updNumber ? ` / ${inv.updNumber}` : ""}`,
      formatDate(inv.edoDeadline || inv.dueDate),
      INVOICE_STATUS_LABELS[inv.status] || inv.status,
    ];
  });
  const csv = [header, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\n");
  const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `reestr-schetov-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function FinancePage({ title = "Взаиморасчёты" }: { title?: string }) {
  const router = useRouter();
  const pathname = usePathname() || "";
  const isShippingLine = pathname.startsWith("/shipping-line");
  const orderBase = isShippingLine ? "/shipping-line/orders" : "/shipper/orders";
  const financeBase = isShippingLine ? "/shipping-line/finance" : pathname.startsWith("/shipper/invoices") ? "/shipper/invoices" : "/shipper/finance";
  const searchParams = useSearchParams();
  const [data, setData] = useState<{
    invoices: InvoiceRow[];
    summary: { totalDebt: number; totalPaid: number };
  } | null>(null);
  const [search, setSearch] = useState(searchParams.get("q") || "");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const cols = useResizableColumns("shipper-finance", {
    pickup: 9, orderNumber: 9, driver: 14, route: 20, amount: 9, invoice: 13, edo: 11, paymentDate: 11, status: 11, download: 9,
  });
  const { fontSizePx } = useTableFontSize("shipper-finance", 12);

  useEffect(() => {
    fetch("/api/finance")
      .then(async (r) => {
        const payload = await r.json();
        setData({
          invoices: Array.isArray(payload.invoices) ? payload.invoices : [],
          summary: {
            totalDebt: Number(payload.summary?.totalDebt) || 0,
            totalPaid: Number(payload.summary?.totalPaid) || 0,
          },
        });
      })
      .catch(() => setData({ invoices: [], summary: { totalDebt: 0, totalPaid: 0 } }));
  }, []);

  const invoices = useMemo(() => {
    if (!data?.invoices) return [];
    const q = search.trim().toLowerCase();
    let list = data.invoices;
    if (q) {
      list = list.filter((inv) => {
        const order = inv.trip?.order;
        const route = order ? formatOrderRoute(order) : "";
        return [
          inv.invoiceNumber,
          inv.updNumber,
          order?.orderNumber,
          order?.pickupCity,
          order?.dropoffCity,
          route,
          inv.trip?.assignedDriver?.fullName,
          inv.trip?.assignedVehicle?.truckNumber,
          inv.trip?.assignedVehicle?.makeModel,
          INVOICE_STATUS_LABELS[inv.status],
        ]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q));
      });
    }
    const now = Date.now();
    return [...list].sort((a, b) => {
      const aPaid = a.status === "paid";
      const bPaid = b.status === "paid";
      if (aPaid !== bPaid) return aPaid ? 1 : -1;

      const aEdo = new Date(a.edoDeadline || a.dueDate).getTime();
      const bEdo = new Date(b.edoDeadline || b.dueDate).getTime();
      const aOverdue = a.status === "overdue" || (aEdo < now && !aPaid);
      const bOverdue = b.status === "overdue" || (bEdo < now && !bPaid);
      if (aOverdue !== bOverdue) return aOverdue ? -1 : 1;

      return aEdo - bEdo;
    });
  }, [data, search]);

  async function downloadPdf(id: string, invoiceNumber: string) {
    const res = await fetch(`/api/finance/invoices/${id}/pdf`);
    if (!res.ok) {
      alert("Не удалось скачать PDF");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `schet-${invoiceNumber}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  if (!data) return <LoadingSpinner />;

  const th = "pb-2 pr-2 text-xs font-medium text-muted-foreground text-left";
  const td = "py-2 pr-2 align-top max-w-0";

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">{title}</h1>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-muted-foreground">Задолженность</p>
          <p className="text-2xl font-bold text-red-400">{formatCurrency(data.summary.totalDebt)}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Оплачено</p>
          <p className="text-2xl font-bold text-emerald-400">{formatCurrency(data.summary.totalPaid)}</p>
        </Card>
      </div>

      <TableCard tableId="shipper-finance" title="Счета и документы" defaultFontSize={12}>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input
            placeholder="Поиск по № счёта, заявке, маршруту, водителю, статусу..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="max-w-md"
          />
          <Button variant="secondary" onClick={() => { setSearch(""); router.push(financeBase); }}>
            Сбросить
          </Button>
          <Button variant="outline" className="gap-1.5" onClick={() => downloadRegistry(invoices)}>
            <Download size={16} />
            Скачать реестр (Excel)
          </Button>
        </div>
        <div className="overflow-x-auto">
          <table
            data-table-id="shipper-finance"
            className="w-full table-fixed min-w-[1100px]"
            style={{ fontSize: `${fontSizePx}px` }}
          >
            <colgroup>
              {Object.entries(cols.widths).map(([k, pct]) => (
                <col key={k} style={{ width: `${pct}%` }} />
              ))}
            </colgroup>
            <thead>
              <tr className="border-b border-border">
                <ResizableTh colKey="pickup" width={cols.widths.pickup} onResizeStart={cols.startResize} className={th}>Погрузка</ResizableTh>
                <ResizableTh colKey="orderNumber" width={cols.widths.orderNumber} onResizeStart={cols.startResize} className={th}>№</ResizableTh>
                <ResizableTh colKey="driver" width={cols.widths.driver} onResizeStart={cols.startResize} className={th}>Водитель</ResizableTh>
                <ResizableTh colKey="route" width={cols.widths.route} onResizeStart={cols.startResize} className={th}>Маршрут</ResizableTh>
                <ResizableTh colKey="amount" width={cols.widths.amount} onResizeStart={cols.startResize} className={th}>Сумма</ResizableTh>
                <ResizableTh colKey="invoice" width={cols.widths.invoice} onResizeStart={cols.startResize} className={th}>№ счёта / УПД</ResizableTh>
                <ResizableTh colKey="edo" width={cols.widths.edo} onResizeStart={cols.startResize} className={th}>Срок получения в ЭДО</ResizableTh>
                <ResizableTh colKey="paymentDate" width={cols.widths.paymentDate} onResizeStart={cols.startResize} className={th}>Дата оплаты</ResizableTh>
                <ResizableTh colKey="status" width={cols.widths.status} onResizeStart={cols.startResize} className={th}>Статус оплаты</ResizableTh>
                <ResizableTh colKey="download" width={cols.widths.download} onResizeStart={cols.startResize} className={th}>Скачать</ResizableTh>
              </tr>
            </thead>
            <tbody>
              {invoices.map((inv) => {
                const order = inv.trip?.order;
                const route = order ? formatOrderRoute(order) : "—";
                const driverLine = formatDriverVehicleLine(inv.trip?.assignedDriver, inv.trip?.assignedVehicle);
                const isOpen = expanded[inv.id];
                const canExpand = inv.isConsolidated && (inv.lineItems?.length || 0) > 1;

                return (
                  <tr
                    key={inv.id}
                    className={`border-b border-border/50 align-top transition-colors ${
                      order?.id ? "hover:bg-surface-hover/70 cursor-pointer" : ""
                    }`}
                    onClick={() => order?.id && router.push(`${orderBase}/${order.id}`)}
                  >
                      <td className={`${td} whitespace-nowrap`}>
                        {order?.readyDate ? formatDate(order.readyDate) : "—"}
                      </td>
                      <td className={`${td} font-medium text-brand`}>
                        <div className="flex items-center gap-1">
                          {canExpand && (
                            <button
                              type="button"
                              className="text-muted-foreground hover:text-foreground"
                              onClick={(e) => {
                                e.stopPropagation();
                                setExpanded((prev) => ({ ...prev, [inv.id]: !prev[inv.id] }));
                              }}
                            >
                              {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                            </button>
                          )}
                          {order?.orderNumber || "—"}
                        </div>
                      </td>
                      <td className={td}>
                        <TooltipCell title={driverLine}>{driverLine}</TooltipCell>
                      </td>
                      <td className={td}>
                        <TooltipCell title={route}>{route}</TooltipCell>
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{formatCurrency(Number(inv.amount))}</td>
                      <td className={td}>
                        <div>{inv.invoiceNumber}</div>
                        {inv.updNumber && <div className="text-xs text-muted-foreground">УПД: {inv.updNumber}</div>}
                      </td>
                      <td className="py-2 pr-2 whitespace-nowrap">{formatDate(inv.edoDeadline || inv.dueDate)}</td>
                      <td className="py-2 pr-2 whitespace-nowrap">
                        {inv.paymentDueDate ? formatDate(inv.paymentDueDate) : "—"}
                      </td>
                      <td className="py-2 pr-2">
                        <Badge status={inv.status} label={INVOICE_STATUS_LABELS[inv.status]} />
                      </td>
                      <td className="py-2 pr-2 max-w-0" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => downloadPdf(inv.id, inv.invoiceNumber)}
                          className="text-brand text-xs hover:underline whitespace-nowrap"
                        >
                          Скачать PDF
                        </button>
                      </td>
                  </tr>
                );
              })}
              {invoices.flatMap((inv) =>
                expanded[inv.id] && inv.lineItems
                  ? inv.lineItems.map((line) => (
                      <tr key={`${inv.id}-${line.id}`} className="no-zebra border-b border-border/30 bg-surface-hover/40 text-xs">
                        <td className="py-1.5 pr-2 pl-6" colSpan={2}>
                          {line.order?.orderNumber}
                        </td>
                        <td className="py-1.5 pr-2">{line.driver?.fullName || "—"}</td>
                        <td className="py-1.5 pr-2">
                          {line.order ? formatOrderRoute(line.order) : "—"}
                        </td>
                        <td className="py-1.5 pr-2">{formatCurrency(line.amount)}</td>
                        <td colSpan={6} />
                      </tr>
                    ))
                  : []
              )}
            </tbody>
          </table>
        </div>
      </TableCard>
    </div>
  );
}
