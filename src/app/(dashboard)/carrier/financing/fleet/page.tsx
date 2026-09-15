import { redirect } from "next/navigation";

/** РУСИНВЕСТ Флот перенесён в пункт «Авто в лизинг». */
export default function Page() {
  redirect("/carrier/financing/leasing");
}
