import { redirect } from "next/navigation";

/** Настройки убраны из меню — функционал перенесён в «Управление доступом». */
export default function ShipperSettingsPage() {
  redirect("/shipper/employees");
}
