"use client";

import { useState } from "react";
import { Button } from "@/components/ui";
import { FileText } from "lucide-react";

export function GenerateInvoiceButton({ tripId }: { tripId: string }) {
  const [loading, setLoading] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);

  async function generate() {
    setLoading(true);
    try {
      const res = await fetch(`/api/trips/${tripId}/generate-invoice`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Не удалось сформировать документы");
        return;
      }
      setPreview(data.description);
      if (data.pdfUrl) window.open(data.pdfUrl, "_blank");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-3">
      <Button type="button" variant="outline" className="gap-2" onClick={generate} disabled={loading}>
        <FileText size={16} />
        {loading ? "Формирование..." : "Сформировать счёт, акт"}
      </Button>
      {preview && (
        <div className="rounded-xl border border-border bg-surface-hover/50 p-3 text-sm text-muted-foreground leading-relaxed">
          {preview}
        </div>
      )}
    </div>
  );
}
