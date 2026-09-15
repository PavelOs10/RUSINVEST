import { requireSession } from "@/lib/auth";
import { DispatcherInvoicesPage } from "@/components/features/dispatcher-invoices-page";

export default async function DispatcherInvoicesRoute() {
  await requireSession(["dispatcher", "admin"]);
  return <DispatcherInvoicesPage />;
}
