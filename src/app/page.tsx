import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { getDashboardPath } from "@/lib/constants";

export default async function HomePage() {
  const session = await getSession();
  if (session) redirect(getDashboardPath(session.role));
  redirect("/login");
}
