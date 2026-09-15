import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";

export default async function ShipperFinanceRedirect() {
  await requireSession(["shipper"]);
  redirect("/shipper/invoices");
}
