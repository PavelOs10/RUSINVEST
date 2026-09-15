"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Eye, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Button, Input, Select, Badge } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";
import { FileDropzone, type DropFile } from "@/components/ui/file-dropzone";
import { DOCUMENT_TYPE_LABELS, VERIFICATION_STATUS_LABELS } from "@/lib/constants";
import {
  ARCHIVE_VERIFICATION_LABELS,
  COPY_KIND_OPTIONS,
  ORDER_ARCHIVE_DOC_TYPES,
  PLATFORM_REQUIRED_DOC_TYPES,
  isRequiredArchiveDocType,
  requiredDocsForOrder,
} from "@/lib/document-access";
import { completenessLabel, missingDocumentStatus, rejectedDocumentHint } from "@/lib/document-status";
import { GenerateInvoiceButton } from "@/components/features/generate-invoice-button";
import { DocumentViewer } from "@/components/features/document-viewer";
import { formatDateTime } from "@/lib/utils";

type DocRow = {
  id: string;
  documentType: string;
  title?: string | null;
  documentNumber?: string | null;
  documentDate?: string | null;
  copyKind?: string | null;
  fileName: string;
  fileSize: number;
  uploadedAt: string;
  uploadedBy?: { fullName: string };
  verificationStatus: string;
  reviewComment?: string | null;
  sharedWithRusinvest?: boolean;
  markedForDeletion?: boolean;
  actions?: Array<{ id: string; action: string; comment?: string | null; createdAt: string; actor?: { fullName: string } }>;
};

type ArchiveRow =
  | { kind: "file"; type: string; required: boolean; doc: DocRow }
  | { kind: "missing"; type: string; required: true };

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

function typeLabel(value: string) {
  return ORDER_ARCHIVE_DOC_TYPES.find((o) => o.value === value)?.label || DOCUMENT_TYPE_LABELS[value] || value;
}

const ACTION_LABELS: Record<string, string> = {
  uploaded: "Загружен",
  replaced: "Файл заменён",
  sent_to_rusinvest: "Отправлен в РУСИНВЕСТ",
  approved: "Принят",
  rejected: "Отклонён",
  replacement_required: "Требуется замена",
  deleted: "Удалён",
  marked_for_deletion: "Помечен на удаление",
  unmarked_for_deletion: "Снята пометка удаления",
};

const ICON_BTN =
  "inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border text-muted-foreground transition-colors hover:border-brand/40 hover:text-brand";

export function TripDocumentsPanel({
  tripId,
  orderId,
  mode,
  linkedPlatformOrderId,
  requiredTypes,
  canAssignRequired = true,
  canReview,
  onRequiredChange,
  onLinked: _onLinked,
}: {
  tripId: string;
  orderId: string;
  mode: "internal" | "platform";
  linkedPlatformOrderId?: string | null;
  requiredTypes?: string[];
  canAssignRequired?: boolean;
  canReview?: boolean;
  onRequiredChange?: (types: string[]) => void;
  onLinked?: (orderId: string) => void;
}) {
  const internal = mode === "internal";
  const [docs, setDocs] = useState<DocRow[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [historyId, setHistoryId] = useState<string | null>(null);
  const [previewDoc, setPreviewDoc] = useState<DocRow | null>(null);
  const [saving, setSaving] = useState(false);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [assignOpen, setAssignOpen] = useState(false);
  const [assigned, setAssigned] = useState<string[]>(() => requiredTypes || []);
  const [form, setForm] = useState({
    documentType: ORDER_ARCHIVE_DOC_TYPES[0].value,
    title: "",
    documentDate: "",
    documentNumber: "",
    copyKind: "scan",
    files: [] as DropFile[],
  });

  useEffect(() => {
    if (requiredTypes !== undefined) setAssigned(requiredTypes);
  }, [requiredTypes]);

  const load = useCallback(async () => {
    const res = await fetch(`/api/documents?tripId=${encodeURIComponent(tripId)}`);
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.documents || data.data || [];
    setDocs(list);
  }, [tripId]);

  useEffect(() => {
    load();
  }, [load]);

  const effectiveRequired = useMemo(() => {
    if (requiredTypes !== undefined) {
      return requiredDocsForOrder({
        orderSource: mode === "platform" ? "platform" : "carrier_own",
        linkedPlatformOrderId,
        requiredDocumentTypes: assigned.length ? assigned : requiredTypes,
      });
    }
    return requiredDocsForOrder({
      orderSource: mode === "platform" ? "platform" : "carrier_own",
      linkedPlatformOrderId,
      requiredDocumentTypes: assigned,
    });
  }, [assigned, requiredTypes, mode, linkedPlatformOrderId]);

  const rows = useMemo<ArchiveRow[]>(() => {
    const byType = new Map<string, DocRow[]>();
    for (const doc of docs) {
      const list = byType.get(doc.documentType) || [];
      list.push(doc);
      byType.set(doc.documentType, list);
    }
    const result: ArchiveRow[] = [];
    for (const spec of ORDER_ARCHIVE_DOC_TYPES) {
      const files = byType.get(spec.value) || [];
      const required = isRequiredArchiveDocType(spec.value, effectiveRequired);
      if (files.length) {
        for (const doc of files) {
          result.push({ kind: "file", type: spec.value, required, doc });
        }
      } else if (required) {
        result.push({ kind: "missing", type: spec.value, required: true });
      }
    }
    for (const doc of docs) {
      if (!ORDER_ARCHIVE_DOC_TYPES.some((o) => o.value === doc.documentType)) {
        result.push({ kind: "file", type: doc.documentType, required: false, doc });
      }
    }
    return result;
  }, [docs, effectiveRequired]);

  const requiredFilled = effectiveRequired.filter((t) =>
    docs.some((d) => d.documentType === t && d.verificationStatus !== "rejected")
  ).length;
  const requiredTotal = effectiveRequired.length;
  const hasRejected = docs.some((d) => d.verificationStatus === "rejected");
  const financeReady = requiredTotal > 0 && requiredFilled === requiredTotal && !hasRejected;
  const missingMeta = missingDocumentStatus("carrier");

  function openUpload(documentType?: string, files?: DropFile[]) {
    setForm((p) => ({
      ...p,
      documentType: (documentType as typeof p.documentType) || p.documentType,
      files: files || [],
      title: "",
      documentNumber: "",
      documentDate: "",
    }));
    setUploadOpen(true);
  }

  async function upload() {
    const files = form.files.filter((f) => f.file).sort((a, b) => Number(Boolean(b.isCover)) - Number(Boolean(a.isCover)));
    if (!files.length) return;
    setSaving(true);
    const label = typeLabel(form.documentType);
    const today = new Date().toISOString().slice(0, 10);
    try {
      for (const item of files) {
        const file = item.file as File;
        const title = form.title.trim() || `${label} · ${file.name}`;
        const fd = new FormData();
        fd.append("file", file);
        fd.append("entityType", "trip");
        fd.append("entityId", tripId);
        fd.append("tripId", tripId);
        fd.append("documentType", form.documentType);
        fd.append("title", title);
        fd.append("documentDate", form.documentDate || today);
        if (form.documentNumber) fd.append("documentNumber", form.documentNumber);
        if (form.copyKind) fd.append("copyKind", form.copyKind);
        const res = await fetch("/api/documents", { method: "POST", body: fd });
        if (res.status === 409) {
          const data = await res.json().catch(() => ({}));
          const choice = window.confirm(
            `Похожий файл уже есть (${data.duplicate?.fileName || "документ"}). OK — загрузить как новую версию, Отмена — не добавлять.`
          );
          if (!choice) return;
          fd.append("duplicateAction", "version");
          const retry = await fetch("/api/documents", { method: "POST", body: fd });
          if (!retry.ok) {
            const err = await retry.json().catch(() => ({}));
            alert(err.error || "Не удалось загрузить документ");
            return;
          }
        } else if (!res.ok) {
          const data = await res.json().catch(() => ({}));
          alert(data.error || "Не удалось загрузить документ");
          return;
        }
      }
      setForm((p) => ({ ...p, files: [], title: "", documentNumber: "", documentDate: "" }));
      setUploadOpen(false);
      await load();
    } finally {
      setSaving(false);
    }
  }

  async function replaceFile(id: string, file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch(`/api/documents/${id}`, { method: "PATCH", body: fd });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось заменить файл");
      return;
    }
    await load();
  }

  async function markForDeletion(id: string) {
    if (!confirm("Пометить документ на удаление? Физически удалить его сможет только директор платформы.")) return;
    const res = await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "mark_for_deletion" }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось пометить на удаление");
      return;
    }
    await load();
  }

  async function sendSelected() {
    if (!selected.length) return;
    setSaving(true);
    for (const id of selected) {
      await fetch(`/api/documents/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "send_to_rusinvest" }),
      });
    }
    setSaving(false);
    setSelected([]);
    await load();
  }

  async function review(id: string, verificationStatus: string) {
    let reviewComment = "";
    if (verificationStatus === "rejected" || verificationStatus === "replacement_required") {
      reviewComment = prompt("Причина отклонения / замены") || "";
      if (verificationStatus === "rejected" && !reviewComment.trim()) {
        alert("Укажите причину отклонения");
        return;
      }
    }
    await fetch(`/api/documents/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "review", verificationStatus, reviewComment }),
    });
    await load();
  }

  async function saveRequired(next: string[]) {
    setAssigned(next);
    onRequiredChange?.(next);
    const res = await fetch(`/api/orders/${orderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ requiredDocumentTypes: next }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error || "Не удалось сохранить обязательные документы");
    }
  }

  function toggleRequired(value: string) {
    const current = assigned.length ? assigned : internal ? [] : [...PLATFORM_REQUIRED_DOC_TYPES];
    const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
    void saveRequired(next);
  }

  async function downloadAll() {
    const files = docs.filter((d) => !d.markedForDeletion);
    if (!files.length) return;
    const res = await fetch("/api/documents/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids: files.map((d) => d.id) }),
    });
    if (!res.ok) return;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "documents.zip";
    a.click();
    URL.revokeObjectURL(url);
  }

  const checkboxSource = assigned.length ? assigned : internal ? [] : [...PLATFORM_REQUIRED_DOC_TYPES];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-semibold">Копии документов по рейсу</h3>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {requiredTotal
              ? `Обязательные: ${completenessLabel(requiredFilled, requiredTotal)}`
              : internal
                ? "Обязательные документы не назначены"
                : "Обязательный комплект для площадки"}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="secondary" disabled={!docs.length} onClick={downloadAll}>
            <Download size={14} /> Скачать все
          </Button>
          <Button type="button" size="sm" onClick={() => openUpload()}>
            <Plus size={14} /> Добавить документы
          </Button>
          {financeReady && <GenerateInvoiceButton tripId={tripId} />}
        </div>
      </div>

      {canAssignRequired ? (
        <div className="rounded-xl border border-border">
          <button
            type="button"
            className="flex w-full items-center justify-between px-3 py-2 text-left text-sm font-medium"
            onClick={() => setAssignOpen((v) => !v)}
          >
            Назначить обязательные документы
            <ChevronDown size={16} className={`text-muted-foreground transition-transform ${assignOpen ? "rotate-180" : ""}`} />
          </button>
          {assignOpen ? (
            <div className="grid gap-2 border-t border-border px-3 py-3 sm:grid-cols-2">
              {ORDER_ARCHIVE_DOC_TYPES.map((opt) => (
                <label key={opt.value} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    className="accent-brand"
                    checked={checkboxSource.includes(opt.value)}
                    onChange={() => toggleRequired(opt.value)}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          ) : null}
        </div>
      ) : null}

      {!uploadOpen ? (
        <FileDropzone
          files={[]}
          onChange={(files) => openUpload(undefined, files)}
          label="Перетащите файлы сюда или нажмите, чтобы выбрать"
          coverHint="Нажмите на фото, чтобы сделать его первым"
        />
      ) : null}

      {!internal && (
        <Button type="button" variant="secondary" size="sm" disabled={!selected.length || saving} onClick={sendSelected}>
          Отправить в РУСИНВЕСТ
        </Button>
      )}

      <DialogModal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Добавить документы по заявке" width={520}>
        <div className="space-y-3">
          <Select
            label="Что за документ?"
            options={ORDER_ARCHIVE_DOC_TYPES.map((o) => ({ value: o.value, label: o.label }))}
            value={form.documentType}
            onChange={(e) => setForm((p) => ({ ...p, documentType: e.target.value as typeof p.documentType }))}
          />
          <Input label="Наименование" value={form.title} onChange={(e) => setForm((p) => ({ ...p, title: e.target.value }))} />
          <Input
            label="Номер документа"
            value={form.documentNumber}
            onChange={(e) => setForm((p) => ({ ...p, documentNumber: e.target.value }))}
          />
          <Select
            label="Вид экземпляра"
            options={[...COPY_KIND_OPTIONS]}
            value={form.copyKind}
            onChange={(e) => setForm((p) => ({ ...p, copyKind: e.target.value }))}
          />
          <FileDropzone
            files={form.files}
            onChange={(files) => setForm((p) => ({ ...p, files }))}
            label="Перетащите файлы сюда или нажмите, чтобы выбрать"
            coverHint="Нажмите на фото, чтобы сделать его первым"
          />
          <p className="text-xs text-muted-foreground">
            Можно прикрепить несколько файлов. Первое фото станет обложкой. Наименование подставится автоматически, если
            оставить поле пустым.
          </p>
          <Button type="button" disabled={saving || !form.files.some((f) => f.file)} onClick={upload}>
            {saving ? "Сохранение…" : "Прикрепить"}
          </Button>
        </div>
      </DialogModal>

      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="min-w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-surface-hover/60 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
              {!internal && <th className="px-3 py-2.5" />}
              <th className="px-3 py-2.5">Категория</th>
              <th className="px-3 py-2.5">Наименование</th>
              <th className="px-3 py-2.5">Статус</th>
              <th className="px-3 py-2.5">Автор</th>
              <th className="px-3 py-2.5">Добавлен</th>
              <th className="px-3 py-2.5">Размер</th>
              <th className="px-3 py-2.5">Действия</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">
                  Документов пока нет
                </td>
              </tr>
            ) : (
              rows.map((row) =>
                row.kind === "missing" ? (
                  <tr key={`missing-${row.type}`} className="border-b border-border/60 bg-red-50/50 dark:bg-red-500/10">
                    {!internal && <td className="px-3 py-2.5" />}
                    <td className="px-3 py-2.5 font-medium">
                      {typeLabel(row.type)}
                      <span className="ml-1.5 text-[10px] font-normal uppercase text-brand">обязательный</span>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">—</td>
                    <td className="px-3 py-2.5">
                      <Badge status={missingMeta.status} label={missingMeta.label} />
                      <p className="mt-1 text-xs text-red-600">Обязательный документ не загружен — {missingMeta.label}</p>
                    </td>
                    <td className="px-3 py-2.5 text-muted-foreground">—</td>
                    <td className="px-3 py-2.5 text-muted-foreground">—</td>
                    <td className="px-3 py-2.5 text-muted-foreground">—</td>
                    <td className="px-3 py-2.5">
                      <Button type="button" size="sm" variant="secondary" onClick={() => openUpload(row.type)}>
                        <Plus size={14} /> Добавить
                      </Button>
                    </td>
                  </tr>
                ) : (
                  <tr
                    key={row.doc.id}
                    className={`border-b border-border/60 align-top ${row.doc.markedForDeletion ? "bg-red-50/50" : ""}`}
                  >
                    {!internal ? (
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          checked={selected.includes(row.doc.id)}
                          onChange={(e) =>
                            setSelected((prev) =>
                              e.target.checked ? [...prev, row.doc.id] : prev.filter((x) => x !== row.doc.id)
                            )
                          }
                        />
                      </td>
                    ) : null}
                    <td className="px-3 py-2.5">
                      {typeLabel(row.type)}
                      {row.required && (
                        <span className="ml-1.5 text-[10px] font-normal uppercase text-brand">обяз.</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium">{row.doc.title || row.doc.fileName}</div>
                      {row.doc.documentNumber && (
                        <div className="text-xs text-muted-foreground">№ {row.doc.documentNumber}</div>
                      )}
                      {row.doc.reviewComment && (
                        <div className="text-xs text-red-600">{rejectedDocumentHint(row.doc.reviewComment)}</div>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {row.doc.markedForDeletion ? (
                        <span className="rounded-full bg-red-100 px-2 py-0.5 text-[11px] font-medium text-red-700">
                          На удаление
                        </span>
                      ) : (
                        <>
                          <span className="text-xs">
                            {ARCHIVE_VERIFICATION_LABELS[row.doc.verificationStatus] ||
                              VERIFICATION_STATUS_LABELS[row.doc.verificationStatus] ||
                              "Загружен"}
                          </span>
                          {row.doc.verificationStatus === "rejected" && (
                            <p className="mt-1 text-xs text-red-600">{rejectedDocumentHint(row.doc.reviewComment)}</p>
                          )}
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2.5">{row.doc.uploadedBy?.fullName || "—"}</td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{formatDateTime(row.doc.uploadedAt)}</td>
                    <td className="px-3 py-2.5">{formatSize(row.doc.fileSize)}</td>
                    <td className="px-3 py-2.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          className={ICON_BTN}
                          title="Просмотреть"
                          onClick={() => setPreviewDoc(row.doc)}
                        >
                          <Eye size={14} />
                        </button>
                        <a
                          href={`/api/documents/${row.doc.id}?download=1`}
                          className={ICON_BTN}
                          title="Скачать"
                        >
                          <Download size={14} />
                        </a>
                        <label className={`${ICON_BTN} cursor-pointer`} title="Заменить">
                          <RefreshCw size={14} />
                          <input
                            type="file"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              if (file) replaceFile(row.doc.id, file);
                              e.target.value = "";
                            }}
                          />
                        </label>
                        {!row.doc.markedForDeletion && (
                          <button
                            type="button"
                            className={`${ICON_BTN} hover:border-red-300 hover:text-red-600`}
                            title="Пометить на удаление"
                            onClick={() => markForDeletion(row.doc.id)}
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                        <button
                          type="button"
                          className="rounded-lg border border-border px-2 py-1 text-xs"
                          onClick={() => setHistoryId(historyId === row.doc.id ? null : row.doc.id)}
                        >
                          История
                        </button>
                        {canReview && !internal && (
                          <>
                            <button
                              type="button"
                              className="rounded-lg border border-border px-2 py-1 text-xs"
                              onClick={() => review(row.doc.id, "approved")}
                            >
                              Подтвердить
                            </button>
                            <button
                              type="button"
                              className="rounded-lg border border-red-300 px-2 py-1 text-xs text-red-600"
                              onClick={() => review(row.doc.id, "rejected")}
                            >
                              Отклонить
                            </button>
                          </>
                        )}
                      </div>
                      {historyId === row.doc.id && (
                        <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                          {(row.doc.actions || []).map((a) => (
                            <li key={a.id}>
                              {formatDateTime(a.createdAt)} · {a.actor?.fullName} · {ACTION_LABELS[a.action] || a.action}
                              {a.comment ? ` — ${a.comment}` : ""}
                            </li>
                          ))}
                          {!row.doc.actions?.length && <li>Записей нет</li>}
                        </ul>
                      )}
                    </td>
                  </tr>
                )
              )
            )}
          </tbody>
        </table>
      </div>
      {previewDoc && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" onClick={() => setPreviewDoc(null)}>
          <div className="h-[88vh] w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            <DocumentViewer
              documentId={previewDoc.id}
              fileName={previewDoc.fileName}
              mimeType={undefined}
              onClose={() => setPreviewDoc(null)}
              className="h-full"
            />
          </div>
        </div>
      )}
    </div>
  );
}
