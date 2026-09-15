import { Advantages } from "@/components/advantages";
import { Calculator } from "@/components/calculator";
import { Hero } from "@/components/hero";
import { HowItWorks } from "@/components/how-it-works";
import { OrdersFeed } from "@/components/orders-feed";
import { PlatformShowcase } from "@/components/platform-showcase";
import { getPublicOrdersServer } from "@/lib/orders";

export const revalidate = 30;

export default async function HomePage() {
  const initial = await getPublicOrdersServer({ pageSize: "6" });

  return (
    <>
      <Hero />
      <PlatformShowcase />
      <OrdersFeed
        initialOrders={initial?.items || []}
        initialGeneratedAt={initial?.generatedAt || null}
        initialUnavailable={!initial}
      />
      <Calculator />
      <HowItWorks />
      <Advantages />
    </>
  );
}
