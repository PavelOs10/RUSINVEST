"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ImagePlus, Pencil, Plus, Trash2, Upload } from "lucide-react";
import { Button, EmptyState, Input, LoadingSpinner } from "@/components/ui";
import { DialogModal } from "@/components/ui/dialog-modal";

export type FinancingPartnerRow = {
  id: string;
  name: string;
  isActive: boolean;
  sortOrder: number;
  hasLogo: boolean;
  logoUrl: string | null;
};

const LOGO_ACCEPT = "image/jpeg,image/png,image/webp,image/gif";

export function AdminFinancingPartnersModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [partners, setPartners] = useState<FinancingPartnerRow[] | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [isActive, setIsActive] = useState(true);
  const [sortOrder, setSortOrder] = useState("0");
  const [logo, setLogo] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/financing-partners");
    const json = await res.json();
    setPartners(res.ok ? json.partners || [] : []);
  }, []);

  useEffect(() => {
    if (open) load();
  }, [open, load]);

  useEffect(() => {
    if (!logo) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(logo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logo]);

  function resetForm() {
    setEditingId(null);
    setName("");
    setIsActive(true);
    setSortOrder("0");
    setLogo(null);
    setError("");
    setDragOver(false);
    if (fileRef.current) fileRef.current.value = "";
  }

  function startEdit(p: FinancingPartnerRow) {
    setEditingId(p.id);
    setName(p.name);
    setIsActive(p.isActive);
    setSortOrder(String(p.sortOrder));
    setLogo(null);
    setError("");
    if (fileRef.current) fileRef.current.value = "";
  }

  function pickLogo(file: File | null | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/") && !/\.(jpe?g|png|webp|gif)$/i.test(file.name)) {
      setError("Допустимые форматы логотипа: JPG, PNG, WEBP, GIF");
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setError("Файл слишком большой (макс. 6 МБ)");
      return;
    }
    setError("");
    setLogo(file);
  }

  async function save() {
    setError("");
    if (!name.trim()) {
      setError("Укажите название партнёра");
      return;
    }
    if (!editingId && !logo) {
      setError("Прикрепите логотип — нажмите на поле загрузки или перетащите файл");
      return;
    }
    setSaving(true);
    const fd = new FormData();
    fd.set("name", name.trim());
    fd.set("isActive", isActive ? "true" : "false");
    fd.set("sortOrder", sortOrder || "0");
    if (logo) fd.set("logo", logo);
    const res = await fetch(editingId ? `/api/financing-partners/${editingId}` : "/api/financing-partners", {
      method: editingId ? "PATCH" : "POST",
      body: fd,
    });
    setSaving(false);
    if (!res.ok) {
      setError((await res.json()).error || "Не удалось сохранить");
      return;
    }
    resetForm();
    load();
  }

  async function remove(p: FinancingPartnerRow) {
    if (!confirm(`Удалить партнёра «${p.name}»?`)) return;
    const res = await fetch(`/api/financing-partners/${p.id}`, { method: "DELETE" });
    if (!res.ok) {
      alert((await res.json()).error || "Не удалось удалить");
      return;
    }
    if (editingId === p.id) resetForm();
    load();
  }

  const existingLogoUrl = editingId ? partners?.find((p) => p.id === editingId)?.logoUrl : null;
  const shownLogo = preview || existingLogoUrl || null;

  return (
    <DialogModal
      open={open}
      onClose={() => {
        resetForm();
        onClose();
      }}
      title="Финансовые партнёры"
      width={720}
      footer={
        <Button
          variant="secondary"
          onClick={() => {
            resetForm();
            onClose();
          }}
        >
          Закрыть
        </Button>
      }
    >
      <div className="max-h-[70vh] space-y-5 overflow-y-auto pr-1">
        <p className="text-sm text-muted-foreground">
          Логотипы автоматически сжимаются в WebP. На сайте перевозчика показываются только партнёры с
          включённым флажком «Показывать на сайте».
        </p>

        {partners === null ? (
          <LoadingSpinner />
        ) : partners.length === 0 ? (
          <EmptyState title="Партнёров пока нет" description="Добавьте первого партнёра формой ниже" />
        ) : (
          <div className="space-y-2">
            {partners.map((p) => (
              <div
                key={p.id}
                className="flex items-center gap-3 rounded-xl border border-border bg-surface-elevated px-3 py-2"
              >
                <div className="flex h-12 w-16 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
                  {p.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={p.logoUrl} alt="" className="max-h-12 max-w-16 object-contain" />
                  ) : (
                    <span className="text-[10px] text-muted-foreground">нет лого</span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{p.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {p.isActive ? "На сайте" : "Скрыт"} · порядок {p.sortOrder}
                    {!p.hasLogo ? " · логотип не загружен" : ""}
                  </p>
                </div>
                <Button variant="ghost" size="sm" type="button" onClick={() => startEdit(p)}>
                  <Pencil size={14} /> Изменить
                </Button>
                <Button variant="ghost" size="sm" type="button" onClick={() => remove(p)}>
                  <Trash2 size={14} />
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="rounded-2xl border border-border p-4">
          <h3 className="mb-3 text-sm font-semibold">
            {editingId ? "Изменить партнёра" : "Добавить партнёра"}
          </h3>
          <div className="space-y-3">
            <Input label="Название" value={name} onChange={(e) => setName(e.target.value)} placeholder="Сбер Бизнес" />
            <div className="grid gap-3 sm:grid-cols-2">
              <Input
                label="Порядок"
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
              <label className="flex items-end gap-2 pb-2 text-sm">
                <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} />
                Показывать на сайте
              </label>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground/80">
                Логотип{editingId ? "" : " *"}
              </label>
              <input
                ref={fileRef}
                type="file"
                accept={LOGO_ACCEPT}
                className="sr-only"
                onChange={(e) => pickLogo(e.target.files?.[0] || null)}
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                onDragEnter={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragOver(true);
                }}
                onDragLeave={() => setDragOver(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOver(false);
                  pickLogo(e.dataTransfer.files?.[0]);
                }}
                className={`flex w-full items-center gap-4 rounded-xl border-2 border-dashed px-4 py-4 text-left transition-colors ${
                  dragOver
                    ? "border-brand bg-brand/5"
                    : error.includes("логотип")
                      ? "border-red-400 bg-red-50/60"
                      : "border-border bg-surface hover:border-brand/50 hover:bg-brand/5"
                }`}
              >
                <div className="flex h-16 w-28 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-white">
                  {shownLogo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={shownLogo} alt="" className="max-h-14 max-w-full object-contain" />
                  ) : (
                    <ImagePlus className="text-muted-foreground" size={22} />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5 text-sm font-medium">
                    <Upload size={14} />
                    {logo
                      ? logo.name
                      : shownLogo
                        ? "Нажмите, чтобы заменить логотип"
                        : "Нажмите или перетащите файл сюда"}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    JPG, PNG, WEBP или GIF, до 6 МБ. Картинка сохранится в сжатом WebP.
                  </p>
                </div>
              </button>
            </div>
            {error && <p className="text-sm text-red-600">{error}</p>}
            <div className="flex gap-2">
              <Button type="button" onClick={save} disabled={saving}>
                <Plus size={14} />
                {saving ? "Сохранение…" : editingId ? "Сохранить изменения" : "Добавить"}
              </Button>
              {editingId && (
                <Button type="button" variant="secondary" onClick={resetForm}>
                  Отмена
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </DialogModal>
  );
}
