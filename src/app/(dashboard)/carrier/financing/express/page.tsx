import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { TripMoneyPage } from "@/components/features/trip-money-page";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ tripId?: string }>;
}) {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.role !== "carrier_owner") redirect("/login");
  const { tripId } = await searchParams;
  return (
    <TripMoneyPage
      companyName={session.companyName}
      fullName={session.fullName}
      role={session.role}
      initialTripId={tripId}
    />
  );
}
