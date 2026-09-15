"use client";

import { Button } from "@/components/ui";
import { FileText } from "lucide-react";

/** Документ не создаётся сразу: пользователь правит поля на вкладке взаиморасчётов. */
export function GenerateInvoiceButton({
  tripId,
  onOpenSettlements,
}: {
  tripId: string;
  onOpenSettlements?: () => void;
}) {
  function openEditor() {
    if (onOpenSettlements) {
      onOpenSettlements();
      return;
    }
    const url = tripId ? `/carrier/trips/${tripId}?tab=settlements` : "";
    if (url) window.location.assign(url);
  }

  return (
    <Button type="button" variant="outline" className="gap-2" onClick={openEditor}>
      <FileText size={16} />
      Создать счёт / УПД
    </Button>
  );
}
