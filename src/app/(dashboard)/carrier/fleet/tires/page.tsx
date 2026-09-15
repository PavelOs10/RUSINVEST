import { Suspense } from "react";
import { TiresPage } from "@/components/features/tires-page";
import { LoadingSpinner } from "@/components/ui";

export default function Page() {
  return (
    <Suspense fallback={<LoadingSpinner />}>
      <TiresPage />
    </Suspense>
  );
}
