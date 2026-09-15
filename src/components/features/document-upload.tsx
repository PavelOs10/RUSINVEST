"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Select } from "@/components/ui";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { DOCUMENT_TYPE_LABELS, ORDER_DOCUMENT_TYPE_OPTIONS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import { Badge } from "@/components/ui";
import { formatDateTime } from "@/lib/utils";
import { Eye, X } from "lucide-react";
import { DocumentViewer } from "@/components/features/document-viewer";

export function DocumentUpload({
  entityType,
  entityId,
  tripId,
  typeOptions,
  defaultType,
  onUploaded,
}: {
  entityType: string;
  entityId: string;
  tripId?: string;
  typeOptions?: ReadonlyArray<{ value: string; label: string }>;
  defaultType?: string;
  onUploaded?: () => void;
}) {
  const router = useRouter();
  const options = typeOptions?.length ? typeOptions : ORDER_DOCUMENT_TYPE_OPTIONS;
  const [files, setFiles] = useState<DropFile[]>([]);
  const [documentType, setDocumentType] = useState(defaultType || options[0]?.value || "transport_note");
  const [loading, setLoading] = useState(false);

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    const incoming = files.map((f) => f.file).filter((f): f is File => Boolean(f));
    if (!incoming.length) return;
    setLoading(true);
    for (const file of incoming) {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("entityType", entityType);
      formData.append("entityId", entityId);
      formData.append("documentType", documentType);
      if (tripId) formData.append("tripId", tripId);
      await fetch("/api/documents", { method: "POST", body: formData });
    }
    setFiles([]);
    onUploaded?.();
    router.refresh();
    setLoading(false);
  }

  return (
    <form onSubmit={handleUpload} className="flex flex-col gap-3">
      <Select
        label="Тип документа"
        className="sm:w-56"
        options={options.map((o) => ({ value: o.value, label: o.label }))}
        value={documentType}
        onChange={(e) => setDocumentType(e.target.value)}
      />
      <FileDropzone
        files={files}
        onChange={setFiles}
        accept=".pdf,.jpg,.jpeg,.png,.doc,.docx,image/*"
        label="Перетащите файлы сюда или нажмите, чтобы выбрать"
      />
      <Button type="submit" disabled={loading || files.length === 0} className="self-start">
        {loading ? "Загрузка..." : "Загрузить"}
      </Button>
    </form>
  );
}

export function DocumentReviewButtons({ id, status }: { id: string; status: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function review(newStatus: string) {
    let reviewComment = "";
    if (newStatus === "rejected" || newStatus === "replacement_required") {
      reviewComment = prompt("Укажите причину") || "";
      if (newStatus === "rejected" && !reviewComment.trim()) {
        alert("При отклонении укажите причину");
        return;
      }
    }
    const verificationStatus = newStatus === "pending" ? "under_review" : newStatus;
    setLoading(true);
    await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", verificationStatus, reviewComment }),
    });
    router.refresh();
    setLoading(false);
  }

  // Можно «назад отклонить» / вернуть на проверку даже после решения
  if (status === "approved") {
    return (
      <div className="flex gap-2">
        <Button size="sm" variant="danger" onClick={() => review("rejected")} disabled={loading}>
          Отклонить
        </Button>
        <Button size="sm" variant="ghost" onClick={() => review("pending")} disabled={loading}>
          На проверку
        </Button>
      </div>
    );
  }
  if (status === "rejected") {
    return (
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => review("approved")} disabled={loading}>
          Подтвердить
        </Button>
        <Button size="sm" variant="ghost" onClick={() => review("pending")} disabled={loading}>
          На проверку
        </Button>
      </div>
    );
  }

  return (
    <div className="flex gap-2">
      <Button size="sm" variant="outline" onClick={() => review("approved")} disabled={loading}>
        Подтвердить
      </Button>
      <Button size="sm" variant="danger" onClick={() => review("rejected")} disabled={loading}>
        Отклонить
      </Button>
      <Button size="sm" variant="ghost" onClick={() => review("replacement_required")} disabled={loading}>
        Замена
      </Button>
    </div>
  );
}

export function DocumentListItem({
  doc,
  canReview,
  canDelete,
  hideVerification,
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
  canDelete?: boolean;
  hideVerification?: boolean;
}) {
  const router = useRouter();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const uploadedLabel = doc.uploadedAt ? `Загружено: ${formatDateTime(doc.uploadedAt)}` : null;

  async function handleDelete() {
    if (!confirm(`Удалить документ «${doc.fileName}»?`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/documents/${doc.id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || "Не удалось удалить документ");
        return;
      }
      router.refresh();
    } finally {
      setDeleting(false);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-3 rounded-xl bg-surface px-4 py-3 text-sm">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{DOCUMENT_TYPE_LABELS[doc.documentType] || doc.documentType}</p>
          <p className="text-muted-foreground truncate">{doc.fileName}</p>
          {uploadedLabel && <p className="text-xs text-muted-foreground mt-0.5">{uploadedLabel}</p>}
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {!hideVerification && (
            <Badge status={doc.verificationStatus} label={VERIFICATION_STATUS_LABELS[doc.verificationStatus]} />
          )}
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
          {canDelete && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleDelete}
              className="p-2 rounded-lg text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 disabled:opacity-50"
              title="Удалить"
            >
              <X size={16} />
            </button>
          )}
          {canReview && <DocumentReviewButtons id={doc.id} status={doc.verificationStatus} />}
        </div>
      </div>

          {previewOpen && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60" onClick={() => setPreviewOpen(false)}>
              <div className="h-[88vh] w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
                <DocumentViewer
                  documentId={doc.id}
                  fileName={doc.fileName}
                  mimeType={doc.mimeType}
                  onClose={() => setPreviewOpen(false)}
                  className="h-full"
                />
              </div>
            </div>
          )}
    </>
  );
}
