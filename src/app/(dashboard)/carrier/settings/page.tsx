import { redirect } from "next/navigation";

/** Настройки убраны из меню — функционал перенесён в «Управление доступом». */
export default function CarrierSettingsPage() {
  redirect("/carrier/employees");
}
