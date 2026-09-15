"use client";

import { useRef, useState } from "react";
import { Badge, Button } from "@/components/ui";
import { DocumentViewer } from "@/components/features/document-viewer";
import { computeTripKit } from "@/lib/trip-document-kit";
import { rejectedDocumentHint } from "@/lib/document-status";
import { DOCUMENT_TYPE_LABELS } from "@/lib/constants";

type DriverDoc = {
  id: string;
  documentType: string;
  fileName: string;
  mimeType?: string | null;
  verificationStatus?: string | null;
  reviewComment?: string | null;
  version?: number | null;
  uploadedAt?: string | Date | null;
};

export function DriverTripDocuments({
  tripId,
  orderNumber,
  order,
  documents,
}: {
  tripId: string;
  orderNumber: string;
  order: {
    orderSource?: string | null;
    linkedPlatformOrderId?: string | null;
    requiredDocumentTypes?: string[] | null;
    optionalDocumentTypes?: string[] | null;
    orderDirection?: string | null;
    pickupType?: string | null;
    returnContainerRequired?: boolean | null;
    specialRequirements?: string | null;
  };
  documents: DriverDoc[];
}) {
  const kit = computeTripKit({ order, documents });
  const inputRef = useRef<HTMLInputElement>(null);
  const [pendingType, setPendingType] = useState("");
  const [replaceId, setReplaceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<DriverDoc | null>(null);
  const [error, setError] = useState("");

  async function send(file: File) {
    setBusy(true);
    setError("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      if (replaceId) {
        const res = await fetch(`/api/documents/${replaceId}`, { method: "PATCH", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Не удалось заменить файл");
      } else {
        fd.append("entityType", "trip");
        fd.append("entityId", tripId);
        fd.append("tripId", tripId);
        fd.append("documentType", pendingType);
        const res = await fetch("/api/documents", { method: "POST", body: fd });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Не удалось загрузить файл");
      }
      window.location.reload();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Ошибка загрузки");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950">
        Для закрытия рейса {orderNumber} загрузите документы — {kit.ready} из {kit.total || "N"}
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {kit.slots
          .filter((s) => s.required || s.doc)
          .map((slot) => (
            <div key={slot.type} className="rounded-xl border border-border bg-surface p-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-medium">{slot.label}</p>
                  <Badge status={slot.status} label={slot.statusLabel} />
                </div>
                {slot.doc && (
                  <button type="button" className="text-xs text-brand hover:underline" onClick={() => setPreview(slot.doc as DriverDoc)}>
                    Просмотреть
                  </button>
                )}
              </div>
              {slot.doc?.reviewComment && (slot.status === "rejected" || slot.status === "replacement_required") && (
                <p className="mt-2 text-xs text-red-600">{rejectedDocumentHint(slot.doc.reviewComment)}</p>
              )}
              <Button
                type="button"
                size="sm"
                className="mt-3"
                disabled={busy}
                onClick={() => {
                  setPendingType(slot.type);
                  setReplaceId(slot.doc?.id || "");
                  inputRef.current?.click();
                }}
              >
                {slot.doc
                  ? slot.status === "rejected" || slot.status === "replacement_required"
                    ? "Загрузить заново"
                    : "Заменить"
                  : `Загрузить ${DOCUMENT_TYPE_LABELS[slot.type] || slot.label}`}
              </Button>
            </div>
          ))}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,.jpg,.jpeg,.png,.webp,image/*,application/pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void send(file);
          e.target.value = "";
        }}
      />
      {preview && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-3" onClick={() => setPreview(null)}>
          <div className="h-[85vh] w-full max-w-4xl" onClick={(e) => e.stopPropagation()}>
            <DocumentViewer
              documentId={preview.id}
              fileName={preview.fileName}
              mimeType={preview.mimeType}
              version={preview.version}
              onClose={() => setPreview(null)}
              className="h-full"
            />
          </div>
        </div>
      )}
    </div>
  );
}
