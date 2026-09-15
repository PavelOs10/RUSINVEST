import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";

/** Поиск чужих заявок для кабинета заказчика закрыт: это не его контур. */
export default async function ShipperPlatformPage() {
  await requireSession(["shipper"]);
  redirect("/shipper");
}
