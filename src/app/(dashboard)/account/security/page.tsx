import { AccountSecurityPage } from "@/components/features/account-security-page";
import { requireSession } from "@/lib/auth";

export default async function AccountSecurityRoute() {
  await requireSession();
  return <AccountSecurityPage />;
}
