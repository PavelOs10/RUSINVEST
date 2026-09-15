import { Suspense } from "react";
import { requireSession } from "@/lib/auth";
import { redirect } from "next/navigation";
import { LoadingSpinner } from "@/components/ui";
import { DispatcherProblemsPage } from "@/components/features/dispatcher-problems-page";

export default async function Page() {
  const session = await requireSession(["dispatcher", "admin"]);
  if (!session) redirect("/login");
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <DispatcherProblemsPage />
    </Suspense>
  );
}
