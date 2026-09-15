import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { findPublicOrderByPublicId, resolvePublicOrderToken } from "@/lib/public-orders";

export const dynamic = "force-dynamic";
export const metadata = { title: "Публичная заявка", robots: { index: false, follow: false } };

export default async function PublicOrderContinuationPage({
  params,
}: {
  params: Promise<{ publicId: string }>;
}) {
  const { publicId } = await params;
  const returnUrl = `/public-orders/${encodeURIComponent(publicId)}`;
  const session = await getSession();
  if (!session) {
    redirect(
      `/login?mode=register&role=carrier&source=public_order&orderId=${encodeURIComponent(publicId)}&returnUrl=${encodeURIComponent(returnUrl)}`
    );
  }

  const available = await findPublicOrderByPublicId(publicId);
  if (available) {
    if (session.role === "carrier_owner") redirect(`/carrier/orders/${available.internalId}`);
    if (session.role === "dispatcher" || session.role === "admin") {
      redirect(`/dispatcher/orders/${available.internalId}`);
    }
  }

  const previous = await resolvePublicOrderToken(publicId);
  return (
    <main className="min-h-screen bg-surface px-5 py-20 text-foreground">
      <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-card p-7 shadow-sm">
        <p className="text-sm font-semibold text-brand">Статус заявки</p>
        <h1 className="mt-2 text-2xl font-bold">Заявка больше недоступна</h1>
        <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
          {previous
            ? `Заявка по направлению ${previous.pickupCity} → ${previous.dropoffCity} уже закрыта, назначена или снята с публикации.`
            : "Заявка закрыта или ссылка устарела."}
        </p>
        <Link
          href="/carrier"
          className="mt-6 inline-flex rounded-xl bg-brand px-5 py-3 text-sm font-semibold text-white"
        >
          Посмотреть актуальные заявки
        </Link>
      </div>
    </main>
  );
}
