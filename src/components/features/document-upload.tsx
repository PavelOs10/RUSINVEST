"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { Badge } from "@/components/ui";
import { formatDate } from "@/lib/utils";
import { Eye, X } from "lucide-react";

export function DocumentUpload({
  entityType,
  entityId,
  tripId,
}: {
  entityType: string;
  entityId: string;
  tripId?: string;
}) {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [documentType, setDocumentType] = useState("transport_note");
  const [loading, setLoading] = useState(false);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!file) return;
    setLoading(true);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("entityType", entityType);
    formData.append("entityId", entityId);
    formData.append("documentType", documentType);
    if (tripId) formData.append("tripId", tripId);

    await fetch("/api/documents", { method: "POST", body: formData });
    setFile(null);
    router.refresh();
    setLoading(false);
  }

  return (
    <form onSubmit={handleUpload} className="flex flex-wrap items-end gap-3">
      <Select
        label="Тип документа"
        options={Object.entries(DOCUMENT_TYPE_LABELS).map(([value, label]) => ({ value, label }))}
        value={documentType}
        onChange={(e) => setDocumentType(e.target.value)}
      />
      <div className="space-y-1.5">
        <label className="text-sm text-muted-foreground">Файл</label>
        <input
          type="file"
          onChange={(e) => setFile(e.target.files?.[0] || null)}
          className="text-sm text-muted-foreground file:mr-3 file:rounded-lg file:border-0 file:bg-brand/15 file:px-3 file:py-2 file:text-brand"
          accept=".pdf,.jpg,.jpeg,.png,.doc,.docx"
        />
      </div>
      <Button type="submit" disabled={loading || !file} size="sm">
        {loading ? "Загрузка..." : "Загрузить"}
      </Button>
    </form>
  );
}

export function DocumentReviewButtons({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function review(newStatus: string) {
    setLoading(true);
    await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ verificationStatus: newStatus }),
    });
    router.refresh();
    setLoading(false);
  }

  if (status === "approved" || status === "rejected") return null;

  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => review("approved")} disabled={loading}>
        Принять
      </Button>
      <Button size="sm" variant="danger" onClick={() => review("rejected")} disabled={loading}>
        Отклонить
      </Button>
    </div>
  );
}

export function DocumentListItem({
  doc,
  canReview,
}: {
  doc: {
    id: string;
    documentType: string;
    fileName: string;
    verificationStatus: string;
    uploadedAt?: string | Date;
    mimeType?: string;
    uploadedBy?: { fullName: string };
  };
  canReview?: boolean;
}) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const isPdf = doc.mimeType?.includes("pdf") || doc.fileName.toLowerCase().endsWith(".pdf");
  const uploadedLabel = doc.uploadedAt
    ? `Загружено: ${formatDate(doc.uploadedAt)} ${new Date(doc.uploadedAt).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit" })}`
    : null;

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-sm">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}</p>
          <p className="text-muted-foreground truncate">{doc.fileName}</p>
          {uploadedLabel && <p className="text-xs text-muted-foreground mt-0.5">{uploadedLabel}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Badge status={doc.verificationStatus} label={VERIFICATION_STATUS_LABELS[doc.verificationStatus]} />
          <button
            type="button"
            className="p-2 rounded-lg text-brand hover:bg-brand/10"
            title="Просмотр"
            onClick={() => setPreviewOpen(true)}
          >
            <Eye size={16} />
          </button>
          <a
            href={`/api/documents/${doc.id}?download=1`}
            download={doc.fileName}
            className="text-brand hover:underline text-xs whitespace-nowrap"
          >
            Скачать
          </a>
          {canReview && <DocumentReviewButtons id={doc.id} status={doc.verificationStatus} />}
        </div>
      </div>

      {previewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => setPreviewOpen(false)}>
          <div
            className="relative w-full max-w-4xl max-h-[90vh] rounded-2xl border border-border bg-surface shadow-xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-border">
              <p className="font-semibold truncate">{doc.fileName}</p>
              <button type="button" onClick={() => setPreviewOpen(false)} className="p-1 hover:bg-surface-hover rounded-lg">
                <X size={20} />
              </button>
            </div>
            <div className="flex-1 min-h-[400px] bg-muted/30">
              {isPdf ? (
                <iframe src={`/api/documents/${doc.id}?inline=1`} className="w-full h-[70vh]" title={doc.fileName} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/api/documents/${doc.id}?inline=1`} alt={doc.fileName} className="max-h-[70vh] w-full object-contain" />
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
