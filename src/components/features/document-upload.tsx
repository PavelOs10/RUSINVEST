"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { Badge } from "@/components/ui";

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
        ✓
      </Button>
      <Button size="sm" variant="danger" onClick={() => review("rejected")} disabled={loading}>
        ✗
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
    uploadedBy?: { fullName: string };
  };
  canReview?: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-xl bg-surface px-4 py-3 text-sm">
      <div>
        <p className="font-medium">{DOCUMENT_TYPE_LABELS[doc.documentType]}</p>
        <p className="text-muted-foreground">{doc.fileName}</p>
      </div>
      <div className="flex items-center gap-3">
        <Badge status={doc.verificationStatus} label={VERIFICATION_STATUS_LABELS[doc.verificationStatus]} />
        <a href={`/api/documents/${doc.id}`} className="text-brand hover:underline">Скачать</a>
        {canReview && <DocumentReviewButtons id={doc.id} status={doc.verificationStatus} />}
      </div>
    </div>
  );
}
